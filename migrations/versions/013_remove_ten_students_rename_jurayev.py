"""remove ten students and rename Jurayev H to Jo'rayev Humoyun

Revision ID: 013_remove_ten_students_rename_jurayev
Revises: 012_exam_scores_and_two_students
Create Date: 2026-12-01 12:40:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = '013_remove_ten_students_rename_jurayev'
down_revision: Union[str, None] = '012_exam_scores_and_two_students'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    tables = set(inspector.get_table_names())

    if "students" not in tables:
        return

    # 1. Jurayev H -> Jo'rayev Humoyun
    humoyun = conn.execute(
        sa.text("SELECT id FROM students WHERE last_name = 'Jo''rayev' AND first_name = 'Humoyun' LIMIT 1")
    ).fetchone()
    if not humoyun:
        conn.execute(
            sa.text(
                "UPDATE students SET last_name = 'Jo''rayev', first_name = 'Humoyun' "
                "WHERE last_name IN ('Jurayev', 'Joreyev', 'Jo''rayev', 'Jo‘rayev') AND first_name IN ('H', 'Humoyun')"
            )
        )
    else:
        conn.execute(
            sa.text("DELETE FROM students WHERE last_name IN ('Jurayev', 'Joreyev') AND first_name = 'H'")
        )

    # 2. 10 ta o'quvchini o'chirish
    removed_students = [
        ("Aminov", "Olimjon"),
        ("Karimov", "Bexruzbek"),
        ("Muxammadiyev", "Muxammadjon"),
        ("Muxammadaliyev", "Muhammadjon"),
        ("Mo‘minjonov", "Jumanazar"),
        ("Mominjonov", "Jumanazar"),
        ("Mo‘minov", "Suxrobbek"),
        ("Mominov", "Suxrobbek"),
        ("Rixsitillayev", "Jaxongir"),
        ("Rixsitullayev", "Jahongir"),
        ("Tojiboev", "Islombek"),
        ("Tojiboyev", "Islombek"),
        ("To‘lqinov", "Alisherbek"),
        ("Tolqinov", "Alisher"),
        ("Xamidullayev", "Akbarshox"),
        ("Hamidullayev", "Akbarshox"),
        ("Yo‘ldashev", "Sarvarbek"),
        ("Yoldashev", "Sarvarbek"),
    ]
    for r_ln, r_fn in removed_students:
        conn.execute(
            sa.text("DELETE FROM students WHERE LOWER(last_name) = LOWER(:ln) AND LOWER(first_name) = LOWER(:fn)"),
            {"ln": r_ln, "fn": r_fn}
        )


def downgrade() -> None:
    pass
