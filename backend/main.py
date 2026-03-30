from fastapi import FastAPI, Depends, UploadFile, File, Form, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import text, func
import shutil, os, unicodedata
from datetime import datetime, timezone
from fastapi.middleware.cors import CORSMiddleware
from database import Base, engine, SessionLocal
import models, schemas, utils, auth
from fastapi.staticfiles import StaticFiles

app = FastAPI()
app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")

# Helper function: remove accents and normalize text
def normalize_text(text):
    if not text:
        return ""
    # Normalize to NFD form (decompose characters)
    nfd = unicodedata.normalize('NFD', text)
    # Remove combining marks (diacritics)
    return ''.join(char for char in nfd if unicodedata.category(char) != 'Mn').lower()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

Base.metadata.create_all(bind=engine)
MAIN_ADMIN_USERNAME = "admin"
MAIN_ADMIN_PASSWORD = "admin1"

# Với DB cũ (đã chạy trước khi thêm `is_admin`), có thể chưa có cột này.
def ensure_admin_column():
    try:
        with engine.begin() as conn:
            cols = conn.execute(text("PRAGMA table_info(users)")).fetchall()
            col_names = [c[1] for c in cols]  # c[1] là tên cột
            if "is_admin" not in col_names:
                conn.execute(text("ALTER TABLE users ADD COLUMN is_admin INTEGER DEFAULT 0"))
    except Exception:
        # Không phá app nếu không thể alter (thường do DB chưa tạo).
        pass

ensure_admin_column()


def ensure_main_admin_account():
    db = SessionLocal()
    try:
        main_admin = (
            db.query(models.User)
            .filter(models.User.username == MAIN_ADMIN_USERNAME)
            .first()
        )
        hashed = utils.hash_password(MAIN_ADMIN_PASSWORD)
        if main_admin:
            main_admin.password = hashed
            main_admin.is_admin = 1
        else:
            main_admin = models.User(
                username=MAIN_ADMIN_USERNAME,
                email="admin@local",
                password=hashed,
                is_admin=1,
            )
            db.add(main_admin)
        db.commit()
    finally:
        db.close()


ensure_main_admin_account()

UPLOAD_DIR = "uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

# Dependency
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

# ---------------- AUTH ----------------

@app.post("/register")
def register(user: schemas.UserCreate, db: Session = Depends(get_db)):
    if (user.username or "").strip().lower() == MAIN_ADMIN_USERNAME:
        raise HTTPException(status_code=400, detail="Username reserved")

    existing = db.query(models.User).filter(models.User.username == user.username).first()
    if existing:
        raise HTTPException(status_code=400, detail="Username already exists")

    hashed = utils.hash_password(user.password)

    new_user = models.User(
        username=user.username,
        email=user.email,
        password=hashed
    )

    db.add(new_user)
    db.commit()

    return {"msg": "Registered"}

@app.post("/login")
def login(user: schemas.UserLogin, db: Session = Depends(get_db)):
    db_user = db.query(models.User).filter(models.User.username == user.username).first()
    if not db_user or not utils.verify_password(user.password, db_user.password):
        raise HTTPException(status_code=400, detail="Invalid")

    token = auth.create_token(user.username)
    return {"token": token}

# ---------------- AUTH (ROLE) ----------------
@app.get("/me")
def me(token: str, db: Session = Depends(get_db)):
    user = get_current_user(token, db)
    return {
        "username": user.username,
        "is_admin": user_is_admin(user),
        "is_master_admin": is_master_admin(user),
    }

# ---------------- PHOTO ----------------

@app.post("/upload")
def upload_photo(
    title: str = Form(...),
    description: str = Form(...),
    file: UploadFile = File(...),
    token: str = Form(...),
    db: Session = Depends(get_db)
):
    username = auth.get_user(token)
    if not username:
        raise HTTPException(401, "Invalid token")

    user = db.query(models.User).filter(models.User.username == username).first()

    file_path = f"{UPLOAD_DIR}/{file.filename}"
    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    photo = models.Photo(
        title=title,
        description=description,
        image_url=file_path,
        uploaded_at=datetime.now(timezone.utc),
        user_id=user.id
    )
    db.add(photo)
    db.commit()

    return {"msg": "Uploaded"}

@app.get("/photos")
def get_photos(token: str, db: Session = Depends(get_db)):
    username = auth.get_user(token)

    if not username:
        raise HTTPException(status_code=401, detail="Invalid token")  # 👈 thêm dòng này

    user = db.query(models.User).filter(models.User.username == username).first()

    photos = db.query(models.Photo).filter(models.Photo.user_id == user.id).all()
    result = []
    for photo in photos:
        likes_count = db.query(models.Like).filter(models.Like.photo_id == photo.id).count()
        user_liked = db.query(models.Like).filter(models.Like.user_id == user.id, models.Like.photo_id == photo.id).first() is not None
        result.append({
            "id": photo.id,
            "title": photo.title,
            "description": photo.description,
            "image_url": photo.image_url,
            "uploaded_at": photo.uploaded_at,
            "likes": likes_count,
            "liked": user_liked
        })
    return result

def get_current_user(token: str, db: Session):
    username = auth.get_user(token)
    if not username:
        raise HTTPException(status_code=401, detail="Invalid token")

    user = db.query(models.User).filter(models.User.username == username).first()
    if not user:
        raise HTTPException(status_code=401, detail="Invalid user")

    return user


def require_admin_user(token: str, db: Session):
    user = get_current_user(token, db)
    if not user_is_admin(user):
        raise HTTPException(status_code=403, detail="Admin only")
    return user


def is_master_admin(user: models.User):
    return (user.username or "").strip().lower() == MAIN_ADMIN_USERNAME


def user_is_admin(user: models.User):
    return bool(user.is_admin) or is_master_admin(user)


# ---------------- ADMIN ----------------
@app.get("/admin/users")
def admin_users(token: str, db: Session = Depends(get_db)):
    require_admin_user(token, db)
    users = db.query(models.User).all()
    result = []
    for u in users:
        result.append({
            "id": u.id,
            "username": u.username,
            "email": u.email,
            "is_admin": user_is_admin(u),
            "is_master_admin": is_master_admin(u),
        })
    return result


@app.post("/admin/users/{user_id}/grant-admin")
def admin_grant_admin(user_id: int, token: str, db: Session = Depends(get_db)):
    require_admin_user(token, db)
    user = db.query(models.User).filter(models.User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    user.is_admin = 1
    db.commit()
    return {"msg": "Granted admin"}


@app.post("/admin/users/{user_id}/revoke-admin")
def admin_revoke_admin(user_id: int, token: str, db: Session = Depends(get_db)):
    current_admin = require_admin_user(token, db)
    if not is_master_admin(current_admin):
        raise HTTPException(status_code=403, detail="Only main admin can revoke admin")
    user = db.query(models.User).filter(models.User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if is_master_admin(user):
        raise HTTPException(status_code=400, detail="Cannot revoke main admin")

    user.is_admin = 0
    db.commit()
    return {"msg": "Revoked admin"}


@app.get("/admin/photos")
def admin_photos(token: str, db: Session = Depends(get_db)):
    require_admin_user(token, db)

    # Thay vì trả chi tiết từng ảnh, chỉ trả tổng số ảnh mỗi user.
    rows = (
        db.query(
            models.User.id.label("user_id"),
            models.User.username.label("owner_username"),
            func.count(models.Photo.id).label("photos_count"),
        )
        .outerjoin(models.Photo, models.Photo.user_id == models.User.id)
        .group_by(models.User.id, models.User.username)
        .all()
    )

    return [
        {
            "user_id": r.user_id,
            "owner_username": r.owner_username,
            "photos_count": r.photos_count,
        }
        for r in rows
    ]


@app.delete("/admin/photos/{photo_id}")
def admin_delete_photo(photo_id: int, token: str, db: Session = Depends(get_db)):
    require_admin_user(token, db)

    photo = db.query(models.Photo).filter(models.Photo.id == photo_id).first()
    if not photo:
        raise HTTPException(status_code=404, detail="Photo not found")

    # Nếu FK không bật cascade, xóa likes trước cho an toàn.
    db.query(models.Like).filter(models.Like.photo_id == photo_id).delete(synchronize_session=False)
    db.delete(photo)
    db.commit()
    return {"msg": "Deleted"}


@app.delete("/admin/users/{user_id}")
def admin_delete_user(user_id: int, token: str, db: Session = Depends(get_db)):
    admin = require_admin_user(token, db)

    user = db.query(models.User).filter(models.User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if is_master_admin(user):
        raise HTTPException(status_code=400, detail="Cannot delete main admin")

    # Không cho admin tự xóa chính mình để tránh khóa hệ thống.
    if user.id == admin.id:
        raise HTTPException(status_code=400, detail="Cannot delete yourself")

    # Lấy các ảnh của user
    photos = db.query(models.Photo).filter(models.Photo.user_id == user.id).all()
    photo_ids = [p.id for p in photos]

    if photo_ids:
        # Xóa likes trên các ảnh của user
        db.query(models.Like).filter(models.Like.photo_id.in_(photo_ids)).delete(synchronize_session=False)
        # Xóa bản ghi ảnh
        db.query(models.Photo).filter(models.Photo.id.in_(photo_ids)).delete(synchronize_session=False)

    # Xóa likes mà user đã thực hiện trên ảnh của người khác
    db.query(models.Like).filter(models.Like.user_id == user.id).delete(synchronize_session=False)

    db.delete(user)
    db.commit()
    return {"msg": "User deleted"}


@app.get("/photos/{photo_id}")
def get_photo(photo_id: int, token: str, db: Session = Depends(get_db)):
    user = get_current_user(token, db)
    photo = db.query(models.Photo).filter(models.Photo.id == photo_id, models.Photo.user_id == user.id).first()
    if not photo:
        raise HTTPException(status_code=404, detail="Photo not found")
    likes_count = db.query(models.Like).filter(models.Like.photo_id == photo_id).count()
    user_liked = db.query(models.Like).filter(models.Like.user_id == user.id, models.Like.photo_id == photo_id).first() is not None
    return {
        "id": photo.id,
        "title": photo.title,
        "description": photo.description,
        "image_url": photo.image_url,
        "uploaded_at": photo.uploaded_at,
        "likes": likes_count,
        "liked": user_liked
    }


@app.delete("/photos/{photo_id}")
def delete_photo(photo_id: int, token: str, db: Session = Depends(get_db)):
    user = get_current_user(token, db)
    photo = db.query(models.Photo).filter(models.Photo.id == photo_id, models.Photo.user_id == user.id).first()
    if not photo:
        raise HTTPException(status_code=404, detail="Photo not found")

    db.delete(photo)
    db.commit()
    return {"msg": "Deleted"}


@app.put("/photos/{photo_id}")
def update_photo(photo_id: int, data: schemas.PhotoCreate, token: str, db: Session = Depends(get_db)):
    user = get_current_user(token, db)
    photo = db.query(models.Photo).filter(models.Photo.id == photo_id, models.Photo.user_id == user.id).first()
    if not photo:
        raise HTTPException(status_code=404, detail="Photo not found")

    photo.title = data.title
    photo.description = data.description
    db.commit()
    return {"msg": "Updated"}

@app.post("/photos/{photo_id}/like")
def like_photo(photo_id: int, token: str, db: Session = Depends(get_db)):
    user = get_current_user(token, db)
    photo = db.query(models.Photo).filter(models.Photo.id == photo_id).first()
    if not photo:
        raise HTTPException(status_code=404, detail="Photo not found")

    existing_like = db.query(models.Like).filter(models.Like.user_id == user.id, models.Like.photo_id == photo_id).first()
    if existing_like:
        raise HTTPException(status_code=400, detail="Already liked")

    like = models.Like(user_id=user.id, photo_id=photo_id)
    db.add(like)
    db.commit()
    return {"msg": "Liked"}

@app.delete("/photos/{photo_id}/like")
def unlike_photo(photo_id: int, token: str, db: Session = Depends(get_db)):
    user = get_current_user(token, db)
    like = db.query(models.Like).filter(models.Like.user_id == user.id, models.Like.photo_id == photo_id).first()
    if not like:
        raise HTTPException(status_code=400, detail="Not liked")

    db.delete(like)
    db.commit()
    return {"msg": "Unliked"}

@app.get("/photos/{photo_id}/likes")
def get_likes(photo_id: int, token: str, db: Session = Depends(get_db)):
    user = get_current_user(token, db)
    photo = db.query(models.Photo).filter(models.Photo.id == photo_id).first()
    if not photo:
        raise HTTPException(status_code=404, detail="Photo not found")

    likes_count = db.query(models.Like).filter(models.Like.photo_id == photo_id).count()
    user_liked = db.query(models.Like).filter(models.Like.user_id == user.id, models.Like.photo_id == photo_id).first() is not None
    return {"likes": likes_count, "liked": user_liked}


@app.get("/search")
def search(q: str = None, token: str = None, from_date: str = None, to_date: str = None, db: Session = Depends(get_db)):
    username = auth.get_user(token)
    if not username:
        raise HTTPException(status_code=401, detail="Invalid token")

    user = db.query(models.User).filter(models.User.username == username).first()
    if not user:
        raise HTTPException(status_code=401, detail="Invalid user")

    # Start with all user's photos
    photos = db.query(models.Photo).filter(models.Photo.user_id == user.id).all()
    
    # Filter by search text (title + description) - normalize & case-insensitive
    if q and q.strip():
        normalized_q = normalize_text(q)
        photos = [p for p in photos if normalized_q in normalize_text(p.title) or normalized_q in normalize_text(p.description)]
    
    # Filter by date range
    if from_date:
        from_datetime = datetime.fromisoformat(from_date)
        photos = [p for p in photos if p.uploaded_at >= from_datetime]
    
    if to_date:
        to_datetime = datetime.fromisoformat(to_date)
        photos = [p for p in photos if p.uploaded_at <= to_datetime]
    
    result = []
    for photo in photos:
        likes_count = db.query(models.Like).filter(models.Like.photo_id == photo.id).count()
        user_liked = db.query(models.Like).filter(models.Like.user_id == user.id, models.Like.photo_id == photo.id).first() is not None
        result.append({
            "id": photo.id,
            "title": photo.title,
            "description": photo.description,
            "image_url": photo.image_url,
            "uploaded_at": photo.uploaded_at,
            "likes": likes_count,
            "liked": user_liked
        })
    return result

app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")