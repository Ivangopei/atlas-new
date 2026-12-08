"""Repository pattern: the SQL for users, clients, tasks, contacts, follow-ups and documents.

Routes call these functions with an open connection instead of writing SQL
themselves. That keeps the route layer about HTTP (status codes, JSON) and
this layer about data, and it lets tests swap in a fake repository.
"""

from app.schemas import (
    ClientCreate,
    ContactCreate,
    DocumentCreate,
    DocumentStatusUpdate,
    FollowUpCreate,
    TaskCreate,
    TaskStatusUpdate,
)

# Shared SELECT so the list and a newly created client come back in the same shape.
CLIENT_SELECT = """
    SELECT
        c.id,
        c.name,
        c.type,
        c.industry,
        c.location,
        c.status,
        ct.name  AS primary_contact,
        ct.email AS primary_email,
        ct.phone AS primary_phone,
        COALESCE(
            (SELECT array_agg(cp.program ORDER BY cp.program)
               FROM client_programs cp
              WHERE cp.client_id = c.id),
            '{}'
        ) AS programs,
        (SELECT COUNT(*)
           FROM tasks t
          WHERE t.client_id = c.id AND t.status <> 'done') AS open_tasks
    FROM clients c
    LEFT JOIN contacts ct ON ct.client_id = c.id AND ct.is_primary
"""


def find_user_by_email(conn, email: str) -> dict | None:
    return conn.execute(
        "SELECT id, email, name, password_hash FROM users WHERE email = %s",
        (email,),
    ).fetchone()


def find_user_by_id(conn, user_id: int) -> dict | None:
    return conn.execute(
        "SELECT id, email, name FROM users WHERE id = %s",
        (user_id,),
    ).fetchone()


def list_clients(conn) -> list[dict]:
    return conn.execute(CLIENT_SELECT + " ORDER BY c.name").fetchall()


def get_client(conn, client_id: int) -> dict | None:
    return conn.execute(CLIENT_SELECT + " WHERE c.id = %s", (client_id,)).fetchone()


def create_client(conn, client: ClientCreate) -> dict:
    """Insert a client, its programs, and its primary contact in one transaction.

    `with conn.transaction()` means either every insert is saved or none are,
    so a failure halfway can't leave a client without its programs.
    """
    with conn.transaction():
        row = conn.execute(
            """
            INSERT INTO clients (name, type, industry, location, status)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING id
            """,
            (client.name, client.type, client.industry, client.location, client.status),
        ).fetchone()
        client_id = row["id"]

        for program in client.programs:
            conn.execute(
                "INSERT INTO client_programs (client_id, program) VALUES (%s, %s)",
                (client_id, program),
            )

        if client.primary_contact:
            conn.execute(
                "INSERT INTO contacts (client_id, name, is_primary) VALUES (%s, %s, true)",
                (client_id, client.primary_contact),
            )

    return get_client(conn, client_id)


def update_client(conn, client_id: int, client: ClientCreate) -> dict | None:
    """Update the client's fields and replace its programs. Contacts are edited on their own."""
    with conn.transaction():
        row = conn.execute(
            """
            UPDATE clients SET name = %s, type = %s, industry = %s, location = %s, status = %s
            WHERE id = %s
            RETURNING id
            """,
            (client.name, client.type, client.industry, client.location, client.status, client_id),
        ).fetchone()
        if row is None:
            return None

        conn.execute("DELETE FROM client_programs WHERE client_id = %s", (client_id,))
        for program in client.programs:
            conn.execute(
                "INSERT INTO client_programs (client_id, program) VALUES (%s, %s)",
                (client_id, program),
            )
    return get_client(conn, client_id)


def delete_client(conn, client_id: int) -> bool:
    # contacts, tasks, projects, documents etc. go with it (ON DELETE CASCADE)
    row = conn.execute("DELETE FROM clients WHERE id = %s RETURNING id", (client_id,)).fetchone()
    return row is not None


TASK_SELECT = """
    SELECT
        t.id,
        t.title,
        t.status,
        t.priority,
        t.due_date,
        t.client_id,
        c.name  AS client,
        t.project_id,
        p.name  AS project,
        t.waiting_on_contact_id,
        ct.name AS waiting_on,
        (t.due_date < CURRENT_DATE AND t.status <> 'done') AS overdue
    FROM tasks t
    JOIN clients c        ON c.id  = t.client_id
    LEFT JOIN projects p  ON p.id  = t.project_id
    LEFT JOIN contacts ct ON ct.id = t.waiting_on_contact_id
"""


def list_tasks(conn, client_id: int | None = None) -> list[dict]:
    if client_id is None:
        return conn.execute(TASK_SELECT + " ORDER BY t.due_date NULLS LAST, t.id").fetchall()
    return conn.execute(
        TASK_SELECT + " WHERE t.client_id = %s ORDER BY t.due_date NULLS LAST, t.id", (client_id,)
    ).fetchall()


def get_task(conn, task_id: int) -> dict | None:
    return conn.execute(TASK_SELECT + " WHERE t.id = %s", (task_id,)).fetchone()


def create_task(conn, task: TaskCreate) -> dict:
    row = conn.execute(
        """
        INSERT INTO tasks (client_id, project_id, title, status, priority, due_date, waiting_on_contact_id)
        VALUES (%s, %s, %s, %s, %s, %s, %s)
        RETURNING id
        """,
        (task.client_id, task.project_id, task.title, task.status, task.priority,
         task.due_date, task.waiting_on_contact_id),
    ).fetchone()
    return get_task(conn, row["id"])


def update_task_status(conn, task_id: int, update: TaskStatusUpdate) -> dict | None:
    row = conn.execute(
        "UPDATE tasks SET status = %s, waiting_on_contact_id = %s WHERE id = %s RETURNING id",
        (update.status, update.waiting_on_contact_id, task_id),
    ).fetchone()
    if row is None:
        return None
    return get_task(conn, task_id)


CONTACT_SELECT = """
    SELECT
        ct.id,
        ct.name,
        ct.role,
        ct.email,
        ct.phone,
        ct.is_primary,
        ct.last_contacted_on,
        c.id   AS client_id,
        c.name AS company
    FROM contacts ct
    JOIN clients c ON c.id = ct.client_id
"""


def list_contacts(conn, client_id: int | None = None) -> list[dict]:
    order = " ORDER BY c.name, ct.is_primary DESC, ct.name"
    if client_id is None:
        return conn.execute(CONTACT_SELECT + order).fetchall()
    return conn.execute(CONTACT_SELECT + " WHERE ct.client_id = %s" + order, (client_id,)).fetchall()


def get_contact(conn, contact_id: int) -> dict | None:
    return conn.execute(CONTACT_SELECT + " WHERE ct.id = %s", (contact_id,)).fetchone()


def _unmark_primary(conn, client_id: int) -> None:
    conn.execute("UPDATE contacts SET is_primary = false WHERE client_id = %s AND is_primary", (client_id,))


def create_contact(conn, contact: ContactCreate) -> dict:
    with conn.transaction():
        has_contacts = conn.execute(
            "SELECT 1 FROM contacts WHERE client_id = %s LIMIT 1", (contact.client_id,)
        ).fetchone()
        # first contact for a client is always the primary one
        make_primary = contact.is_primary or has_contacts is None
        if make_primary:
            _unmark_primary(conn, contact.client_id)

        row = conn.execute(
            """
            INSERT INTO contacts (client_id, name, role, email, phone, is_primary)
            VALUES (%s, %s, %s, %s, %s, %s)
            RETURNING id
            """,
            (contact.client_id, contact.name, contact.role, contact.email, contact.phone, make_primary),
        ).fetchone()
    return get_contact(conn, row["id"])


def make_primary_contact(conn, contact_id: int) -> dict | None:
    """Unmark the client's old primary and mark this one, in one transaction (ATL-6)."""
    with conn.transaction():
        row = conn.execute("SELECT client_id FROM contacts WHERE id = %s", (contact_id,)).fetchone()
        if row is None:
            return None
        # the old one has to go first because of the one_primary_contact_per_client index
        _unmark_primary(conn, row["client_id"])
        conn.execute("UPDATE contacts SET is_primary = true WHERE id = %s", (contact_id,))
    return get_contact(conn, contact_id)


def mark_contacted_today(conn, contact_id: int) -> dict | None:
    row = conn.execute(
        "UPDATE contacts SET last_contacted_on = CURRENT_DATE WHERE id = %s RETURNING id", (contact_id,)
    ).fetchone()
    return None if row is None else get_contact(conn, contact_id)


FOLLOW_UP_SELECT = """
    SELECT
        f.id,
        f.subject,
        f.method,
        f.due_at,
        f.completed_at,
        ct.id   AS contact_id,
        ct.name AS contact,
        ct.last_contacted_on,
        c.id    AS client_id,
        c.name  AS company
    FROM follow_ups f
    JOIN contacts ct ON ct.id = f.contact_id
    JOIN clients c   ON c.id  = ct.client_id
"""


def list_follow_ups(conn, client_id: int | None = None) -> list[dict]:
    if client_id is None:
        return conn.execute(FOLLOW_UP_SELECT + " ORDER BY f.due_at").fetchall()
    return conn.execute(FOLLOW_UP_SELECT + " WHERE c.id = %s ORDER BY f.due_at", (client_id,)).fetchall()


def get_follow_up(conn, follow_up_id: int) -> dict | None:
    return conn.execute(FOLLOW_UP_SELECT + " WHERE f.id = %s", (follow_up_id,)).fetchone()


def create_follow_up(conn, follow_up: FollowUpCreate) -> dict:
    row = conn.execute(
        "INSERT INTO follow_ups (contact_id, subject, method, due_at) VALUES (%s, %s, %s, %s) RETURNING id",
        (follow_up.contact_id, follow_up.subject, follow_up.method, follow_up.due_at),
    ).fetchone()
    return get_follow_up(conn, row["id"])


def complete_follow_up(conn, follow_up_id: int) -> dict | None:
    """Mark done and update when the contact was last reached."""
    with conn.transaction():
        row = conn.execute(
            """
            UPDATE follow_ups SET completed_at = COALESCE(completed_at, now())
            WHERE id = %s
            RETURNING contact_id
            """,
            (follow_up_id,),
        ).fetchone()
        if row is None:
            return None
        conn.execute("UPDATE contacts SET last_contacted_on = CURRENT_DATE WHERE id = %s", (row["contact_id"],))
    return get_follow_up(conn, follow_up_id)


# never selects file_data, the list would get huge. has_file says if there's something to download
DOCUMENT_SELECT = """
    SELECT
        d.id,
        d.name,
        d.category,
        d.file_name,
        d.file_size_bytes,
        d.content_type,
        (d.file_data IS NOT NULL) AS has_file,
        d.requested_on,
        d.uploaded_on,
        d.expires_on,
        c.id   AS client_id,
        c.name AS client,
        CASE
            WHEN d.status = 'received'
             AND d.expires_on IS NOT NULL
             AND d.expires_on <= CURRENT_DATE + 30 THEN 'expiring'
            ELSE d.status
        END AS status
    FROM documents d
    JOIN clients c ON c.id = d.client_id
"""


def list_documents(conn, client_id: int | None = None) -> list[dict]:
    if client_id is None:
        return conn.execute(DOCUMENT_SELECT + " ORDER BY c.name, d.name").fetchall()
    return conn.execute(DOCUMENT_SELECT + " WHERE d.client_id = %s ORDER BY d.name", (client_id,)).fetchall()


def get_document(conn, document_id: int) -> dict | None:
    return conn.execute(DOCUMENT_SELECT + " WHERE d.id = %s", (document_id,)).fetchone()


def create_document(conn, document: DocumentCreate) -> dict:
    row = conn.execute(
        """
        INSERT INTO documents (client_id, name, category, status, requested_on, expires_on)
        VALUES (%s, %s, %s, %s, CURRENT_DATE, %s)
        RETURNING id
        """,
        (document.client_id, document.name, document.category, document.status, document.expires_on),
    ).fetchone()
    return get_document(conn, row["id"])


def update_document_status(conn, document_id: int, update: DocumentStatusUpdate) -> dict | None:
    row = conn.execute(
        "UPDATE documents SET status = %s WHERE id = %s RETURNING id", (update.status, document_id)
    ).fetchone()
    return None if row is None else get_document(conn, document_id)


def save_document_file(conn, document_id: int, file_name: str, content_type: str, data: bytes) -> dict | None:
    """Store the upload and mark the document received."""
    row = conn.execute(
        """
        UPDATE documents
           SET file_name = %s, file_size_bytes = %s, content_type = %s, file_data = %s,
               uploaded_on = CURRENT_DATE, status = 'received'
         WHERE id = %s
        RETURNING id
        """,
        (file_name, len(data), content_type, data, document_id),
    ).fetchone()
    return None if row is None else get_document(conn, document_id)


def get_document_file(conn, document_id: int) -> dict | None:
    return conn.execute(
        "SELECT file_name, content_type, file_data FROM documents WHERE id = %s AND file_data IS NOT NULL",
        (document_id,),
    ).fetchone()
