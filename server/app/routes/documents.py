from urllib.parse import quote

from fastapi import APIRouter, HTTPException, UploadFile, status
from fastapi.responses import Response

from app import repositories
from app.db import get_connection
from app.schemas import DocumentCreate, DocumentStatusUpdate

router = APIRouter(prefix="/api/documents", tags=["documents"])

MAX_FILE_SIZE = 5 * 1024 * 1024  # 5 MB, files live in postgres so keep them small

# only pdfs and images (ATL-8). checked by the first bytes of the file too,
# since the browser's content type is just whatever the file name says
ALLOWED_TYPES = {
    "application/pdf": b"%PDF",
    "image/png": b"\x89PNG",
    "image/jpeg": b"\xff\xd8\xff",
}


@router.get("")
def list_documents(client_id: int | None = None):
    with get_connection() as conn:
        return repositories.list_documents(conn, client_id)


@router.post("", status_code=status.HTTP_201_CREATED)
def create_document(document: DocumentCreate):
    with get_connection() as conn:
        return repositories.create_document(conn, document)


@router.patch("/{document_id}")
def update_status(document_id: int, update: DocumentStatusUpdate):
    with get_connection() as conn:
        document = repositories.update_document_status(conn, document_id, update)
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found.")
    return document


@router.post("/{document_id}/file")
async def upload_file(document_id: int, file: UploadFile):
    expected_start = ALLOWED_TYPES.get(file.content_type or "")
    if expected_start is None:
        raise HTTPException(status_code=415, detail="Only PDF, PNG and JPG files can be uploaded.")

    # read one byte past the limit so we know if it's too big without reading the whole thing
    data = await file.read(MAX_FILE_SIZE + 1)
    if len(data) > MAX_FILE_SIZE:
        raise HTTPException(status_code=413, detail="File is too big. The limit is 5 MB.")
    if not data:
        raise HTTPException(status_code=400, detail="File is empty.")
    if not data.startswith(expected_start):
        raise HTTPException(status_code=415, detail="File doesn't match its type.")

    file_name = (file.filename or "upload").replace("\\", "/").split("/")[-1][:200]

    with get_connection() as conn:
        document = repositories.save_document_file(conn, document_id, file_name, file.content_type, data)
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found.")
    return document


# only signed-in users get here, main.py puts the login check on this router
@router.get("/{document_id}/file")
def download_file(document_id: int):
    with get_connection() as conn:
        stored = repositories.get_document_file(conn, document_id)
    if stored is None:
        raise HTTPException(status_code=404, detail="No file uploaded for this document.")

    # filename* keeps non-english names (e.g. russian) working, filename is the plain fallback
    name = stored["file_name"]
    ascii_name = name.encode("ascii", "ignore").decode().replace('"', "") or "download"
    return Response(
        content=bytes(stored["file_data"]),
        media_type=stored["content_type"] or "application/octet-stream",
        headers={"Content-Disposition": f"attachment; filename=\"{ascii_name}\"; filename*=UTF-8''{quote(name)}"},
    )
