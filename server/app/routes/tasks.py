from fastapi import APIRouter, HTTPException, status

from app import repositories
from app.db import get_connection
from app.schemas import TaskCreate, TaskStatusUpdate

router = APIRouter(prefix="/api/tasks", tags=["tasks"])


@router.get("")
def list_tasks(client_id: int | None = None):
    with get_connection() as conn:
        return repositories.list_tasks(conn, client_id)


@router.post("", status_code=status.HTTP_201_CREATED)
def create_task(task: TaskCreate):
    with get_connection() as conn:
        return repositories.create_task(conn, task)


# used to move a task between to-do / in progress / waiting / done
@router.patch("/{task_id}")
def update_task_status(task_id: int, update: TaskStatusUpdate):
    with get_connection() as conn:
        task = repositories.update_task_status(conn, task_id, update)

    if task is None:
        raise HTTPException(status_code=404, detail="Task not found.")
    return task
