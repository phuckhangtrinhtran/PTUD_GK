import "./App.css"
import { useState, useEffect, useCallback } from "react"

const API = "http://127.0.0.1:8000"

function App() {
  const [email, setEmail] = useState("")
  const [isRegister, setIsRegister] = useState(false)
  const [token, setToken] = useState(localStorage.getItem("token"))
  const [photos, setPhotos] = useState([])
  const [isAdmin, setIsAdmin] = useState(false)
  const [isMasterAdmin, setIsMasterAdmin] = useState(false)
  const [adminView, setAdminView] = useState("dashboard")
  const [roleChecked, setRoleChecked] = useState(false)
  const [adminUsers, setAdminUsers] = useState([])
  const [adminPhotos, setAdminPhotos] = useState([])

  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)

  const [keyword, setKeyword] = useState("")
  const [fromDate, setFromDate] = useState("")
  const [toDate, setToDate] = useState("")
  const [showSearchModal, setShowSearchModal] = useState(false)

  const [editId, setEditId] = useState(null)
  const [editTitle, setEditTitle] = useState("")
  const [editDesc, setEditDesc] = useState("")
  const [showUploadModal, setShowUploadModal] = useState(false)
  const [showEditModal, setShowEditModal] = useState(false)
  const [selectedPhoto, setSelectedPhoto] = useState(null)
  const [sortBy, setSortBy] = useState("date")
  const [sortOrder, setSortOrder] = useState("desc")
  const [showOnlyLiked, setShowOnlyLiked] = useState(false)

  const loadPhotos = useCallback(async (overrideToken = null) => {
    const currentToken = overrideToken || token
    if (!currentToken) {
      setPhotos([])
      return
    }

    const res = await fetch(API + "/photos?token=" + currentToken)

    if (!res.ok) {
      alert("Token hết hạn hoặc sai, vui lòng login lại")
      logout()
      return
    }

    const data = await res.json()

    if (Array.isArray(data)) {
      setPhotos(data)
    } else {
      setPhotos([])
    }
  }, [token])

  const loadMe = useCallback(async (overrideToken = null) => {
    const currentToken = overrideToken || token
    if (!currentToken) return null

    const res = await fetch(API + "/me?token=" + currentToken)
    if (!res.ok) {
      throw new Error("Invalid token")
    }

    return await res.json()
  }, [token])

  const loadAdminUsers = useCallback(async (overrideToken = null) => {
    const currentToken = overrideToken || token
    if (!currentToken) {
      setAdminUsers([])
      return
    }

    const res = await fetch(API + "/admin/users?token=" + currentToken)
    if (!res.ok) {
      throw new Error("Không thể load admin users")
    }

    const data = await res.json()
    setAdminUsers(Array.isArray(data) ? data : [])
  }, [token])

  const loadAdminPhotos = useCallback(async (overrideToken = null) => {
    const currentToken = overrideToken || token
    if (!currentToken) {
      setAdminPhotos([])
      return
    }

    const res = await fetch(API + "/admin/photos?token=" + currentToken)
    if (!res.ok) {
      throw new Error("Không thể load admin photos")
    }

    const data = await res.json()
    setAdminPhotos(Array.isArray(data) ? data : [])
  }, [token])

  useEffect(() => {
    const init = async () => {
      if (!token) {
        setRoleChecked(false)
        return
      }

      setRoleChecked(false)
      try {
        const me = await loadMe(token)
        const adminFlag = !!me?.is_admin
        setIsAdmin(adminFlag)
        setIsMasterAdmin(!!me?.is_master_admin)
        setAdminView(adminFlag ? "dashboard" : "user")

        if (adminFlag) {
          await loadAdminUsers(token)
          await loadAdminPhotos(token)
        }
        await loadPhotos(token)
      } catch (e) {
        alert("Token hết hạn hoặc sai, vui lòng login lại")
        logout()
      } finally {
        setRoleChecked(true)
      }
    }

    init()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, loadMe, loadAdminUsers, loadAdminPhotos, loadPhotos])

  const login = async () => {
    const res = await fetch(API + "/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password })
    })

    if (!res.ok) {
      alert("Sai tài khoản!")
      return
    }

    const data = await res.json()
    const newToken = data.token
    setToken(newToken)
    localStorage.setItem("token", newToken)
  }

  const register = async () => {
    const res = await fetch(API + "/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username,
        email,
        password
      })
    })

    if (!res.ok) {
      alert("Đăng ký thất bại")
      return
    }

    alert("Đăng ký thành công!")
    await login()
  }

  const upload = async (e) => {
    e.preventDefault()

    const form = new FormData(e.target)
    form.append("token", token)

    const res = await fetch(API + "/upload", {
      method: "POST",
      body: form
    })

    if (!res.ok) {
      alert("Upload thất bại")
      return
    }

    await loadPhotos()
  }

  const updatePhoto = async () => {
    const res = await fetch(API + "/photos/" + editId + "?token=" + token, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: editTitle,
        description: editDesc
      })
    })

    if (!res.ok) {
      alert("Update thất bại")
      return
    }

    setEditId(null)
    setShowEditModal(false)
    setSelectedPhoto(null)
    await loadPhotos()
  }

  const del = async (id) => {
    const res = await fetch(API + "/photos/" + id + "?token=" + token, { method: "DELETE" })
    if (!res.ok) {
      alert("Xóa thất bại")
      return
    }
    setSelectedPhoto(null)
    await loadPhotos()
  }

  const grantAdmin = async (userId) => {
    const res = await fetch(
      API + "/admin/users/" + userId + "/grant-admin?token=" + token,
      { method: "POST" }
    )
    if (!res.ok) {
      alert("Cấp quyền admin thất bại")
      return
    }
    await loadAdminUsers()
  }

  const revokeAdmin = async (userId) => {
    const res = await fetch(
      API + "/admin/users/" + userId + "/revoke-admin?token=" + token,
      { method: "POST" }
    )
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      alert(err.detail || "Tước quyền admin thất bại")
      return
    }
    await loadAdminUsers()
  }

  const deleteUser = async (userId) => {
    if (!window.confirm("Bạn chắc chắn muốn xóa user này? Toàn bộ ảnh và like của họ cũng sẽ bị xóa.")) {
      return
    }
    const res = await fetch(API + "/admin/users/" + userId + "?token=" + token, { method: "DELETE" })
    if (!res.ok) {
      alert("Xóa user thất bại")
      return
    }
    await loadAdminUsers()
    await loadAdminPhotos()
  }

  const likePhoto = async (id, currentlyLiked) => {
    const method = currentlyLiked ? "DELETE" : "POST"
    const res = await fetch(API + "/photos/" + id + "/like?token=" + token, { method })
    if (!res.ok) {
      alert("Like thất bại")
      return
    }
    await loadPhotos()
  }

  const loadPhotoDetail = async (id) => {
    const res = await fetch(API + "/photos/" + id + "?token=" + token)
    if (!res.ok) {
      alert("Không thể load ảnh chi tiết")
      return
    }
    const data = await res.json()
    setSelectedPhoto(data)
  }

  const searchPhotos = async () => {
    let url = API + "/search?token=" + token

    if (keyword) {
      url += "&q=" + encodeURIComponent(keyword)
    }

    if (fromDate) {
      url += "&from_date=" + encodeURIComponent(fromDate)
    }

    if (toDate) {
      url += "&to_date=" + encodeURIComponent(toDate)
    }

    const res = await fetch(url)
    if (!res.ok) {
      alert("Search lỗi. Vui lòng đăng nhập lại.")
      logout()
      return
    }

    const data = await res.json()
    setPhotos(Array.isArray(data) ? data : [])
  }

  const resetSearch = async () => {
    setKeyword("")
    setFromDate("")
    setToDate("")
    await loadPhotos()
  }

  const formatUploadedAt = (uploadedAt) => {
    if (!uploadedAt) return ""

    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(uploadedAt)) {
      uploadedAt = uploadedAt + "Z"
    }

    const d = new Date(uploadedAt)
    if (Number.isNaN(d.getTime())) {
      return uploadedAt
    }
    return d.toLocaleString("vi-VN")
  }

  const getSortedPhotos = () => {
    let filtered = [...photos]
    if (showOnlyLiked) {
      filtered = filtered.filter(p => p.liked)
    }
    filtered.sort((a, b) => {
      let compareA, compareB

      if (sortBy === "name") {
        compareA = (a.title || "").toLowerCase()
        compareB = (b.title || "").toLowerCase()
      } else {
        compareA = new Date(a.uploaded_at || 0).getTime()
        compareB = new Date(b.uploaded_at || 0).getTime()
      }

      if (compareA < compareB) return sortOrder === "asc" ? -1 : 1
      if (compareA > compareB) return sortOrder === "asc" ? 1 : -1
      return 0
    })

    return filtered
  }

  const logout = () => {
    localStorage.removeItem("token")
    setToken(null)
    setPhotos([])
    setIsAdmin(false)
    setIsMasterAdmin(false)
    setAdminView("dashboard")
    setRoleChecked(false)
    setAdminUsers([])
    setAdminPhotos([])
    setKeyword("")
    setEditId(null)
    setUsername("")
    setPassword("")
  }

  if (!token) {
    if (isRegister) {
      return (
        <div className="auth-page">
          <div className="login-box">
            <h2>Tạo tài khoản</h2>
            <p className="auth-sub">Tham gia thư viện ảnh của bạn</p>
            <input placeholder="Username" value={username} onChange={e => setUsername(e.target.value)} />
            <input placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} />
            <input
              type={showPassword ? "text" : "password"}
              placeholder="Password"
              value={password}
              onChange={e => setPassword(e.target.value)}
            />
            <label className="show-pw">
              <input
                type="checkbox"
                checked={showPassword}
                onChange={() => setShowPassword(!showPassword)}
              />
              <span>Hiện mật khẩu</span>
            </label>
            <button type="button" className="btn btn-primary" onClick={register}>Đăng ký</button>
            <p className="auth-switch">
              Đã có tài khoản?{" "}
              <span onClick={() => setIsRegister(false)}>Đăng nhập</span>
            </p>
          </div>
        </div>
      )
    }

    return (
      <div className="auth-page">
        <div className="login-box">
          <h2>Đăng nhập</h2>
          <p className="auth-sub">Truy cập bộ sưu tập ảnh của bạn</p>
          <input placeholder="Username" value={username} onChange={e => setUsername(e.target.value)} />
          <input
            type={showPassword ? "text" : "password"}
            placeholder="Password"
            value={password}
            onChange={e => setPassword(e.target.value)}
          />
          <label className="show-pw">
            <input
              type="checkbox"
              checked={showPassword}
              onChange={() => setShowPassword(!showPassword)}
            />
            <span>Hiện mật khẩu</span>
          </label>
          <button type="button" className="btn btn-primary" onClick={login}>Đăng nhập</button>
          <p className="auth-switch">
            Chưa có tài khoản?{" "}
            <span onClick={() => setIsRegister(true)}>Tạo tài khoản</span>
          </p>
        </div>
      </div>
    )
  }

  if (!roleChecked) {
    return <div className="app-loading">Đang tải…</div>
  }

  if (isAdmin && adminView === "dashboard") {
    return (
      <div className="admin-page">
        <h2>Bảng quản trị {isMasterAdmin ? "(Main Admin)" : ""}</h2>
        <p className="admin-sub">Quản lý người dùng và thống kê lưu trữ ảnh</p>
        <div className="admin-toolbar">
          <button type="button" className="btn btn-primary" onClick={() => setAdminView("user")}>Giao diện thư viện</button>
          <button type="button" className="btn btn-ghost" onClick={logout}>Đăng xuất</button>
        </div>

        <p className="admin-section-title">Người dùng</p>
        <div className="admin-grid-users">
          {adminUsers.map(u => (
            <div key={u.id} className="admin-card">
              <p className="admin-card-title">{u.username}</p>
              <p>Email: {u.email || "—"}</p>
              <p>
                Vai trò: {u.is_master_admin ? "Main Admin" : (u.is_admin ? "Admin" : "User")}
              </p>
              <div className="admin-card-actions">
                {!u.is_admin && !u.is_master_admin && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => grantAdmin(u.id)}
                  >
                    Cấp quyền admin
                  </button>
                )}
                {isMasterAdmin && u.is_admin && !u.is_master_admin && (
                  <button
                    type="button"
                    className="btn btn-toolbar"
                    onClick={() => revokeAdmin(u.id)}
                  >
                    Tước quyền admin
                  </button>
                )}
                {!u.is_admin && !u.is_master_admin && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => deleteUser(u.id)}
                  >
                    Xóa user
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <p className="admin-section-title" style={{ marginTop: "32px" }}>Thống kê ảnh theo người dùng</p>
        <div className="admin-grid-stats">
          {adminPhotos.map(p => (
            <div key={p.user_id} className="admin-card">
              <p className="admin-card-title">{p.owner_username}</p>
              <p>Số ảnh đã tải lên: {p.photos_count}</p>
            </div>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-brand">
          <strong>Cloud Gallery</strong>
          <span>Thư viện ảnh</span>
        </div>
        <div className="app-header-actions">
          {isAdmin && (
            <button type="button" className="btn btn-ghost" onClick={() => setAdminView("dashboard")}>
              Quản trị
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={() => setShowUploadModal(true)}>Tải ảnh lên</button>
          <button type="button" className="btn btn-toolbar" onClick={() => setShowSearchModal(true)}>Tìm kiếm</button>
          <button type="button" className="btn btn-ghost" onClick={logout}>Đăng xuất</button>
        </div>
      </header>

      <main className="app-main">
        <div className="toolbar-strip">
          <span className="toolbar-label">Sắp xếp</span>
          <button
            type="button"
            className={"btn btn-toolbar" + (sortBy === "date" ? " is-active" : "")}
            onClick={() => setSortBy("date")}
          >
            Ngày tải lên
          </button>
          <button
            type="button"
            className={"btn btn-toolbar" + (sortBy === "name" ? " is-active" : "")}
            onClick={() => setSortBy("name")}
          >
            Tên ảnh
          </button>
          <button
            type="button"
            className="btn btn-sort-toggle"
            onClick={() => setSortOrder(sortOrder === "asc" ? "desc" : "asc")}
          >
            {sortOrder === "asc" ? "↑ Tăng dần" : "↓ Giảm dần"}
          </button>
          <div className="toolbar-spacer" />
          <button
            type="button"
            className={"btn " + (showOnlyLiked ? "btn-like-on" : "btn-like-off")}
            onClick={() => setShowOnlyLiked(!showOnlyLiked)}
          >
            {showOnlyLiked ? "Đang lọc yêu thích" : "Chỉ ảnh yêu thích"}
          </button>
        </div>

        <div className="gallery-grid">
          {getSortedPhotos().map(p => (
            <article className="photo-card card" key={p.id}>
              <div className="photo-card-media">
                <img src={API + "/" + p.image_url} alt={p.title || ""} />
              </div>
              <div className="photo-card-body">
                <button
                  type="button"
                  className="btn btn-primary photo-card-actions-primary"
                  onClick={() => loadPhotoDetail(p.id)}
                >
                  Xem chi tiết
                </button>

                <div className="photo-meta">
                  <div className="meta-row">
                    <span className="meta-label">Tên</span>
                    <span className="meta-value">{p.title || "—"}</span>
                  </div>
                  <div className="meta-row">
                    <span className="meta-label">Mô tả</span>
                    <span className={"meta-value" + (!p.description ? " muted" : "")}>
                      {p.description || "(Không có mô tả)"}
                    </span>
                  </div>
                  {p.liked && <p className="photo-badge-liked">Đã thích</p>}
                </div>

                <div className="photo-card-actions-row">
                  <button
                    type="button"
                    className={"btn " + (p.liked ? "btn-danger" : "btn-success")}
                    onClick={() => likePhoto(p.id, p.liked)}
                  >
                    {p.liked ? "Đã thích" : "Thích"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-toolbar"
                    onClick={() => {
                      setEditId(p.id)
                      setEditTitle(p.title)
                      setEditDesc(p.description)
                      setShowEditModal(true)
                    }}
                  >
                    Sửa
                  </button>
                  <button type="button" className="btn btn-danger" onClick={() => del(p.id)}>Xóa</button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </main>

      {showEditModal && (
        <div className="modal-overlay" role="presentation" onClick={() => setShowEditModal(false)}>
          <div className="modal-panel" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
            <h3>Chỉnh sửa ảnh</h3>
            <div className="form-group">
              <label htmlFor="edit-title">Tên</label>
              <input
                id="edit-title"
                value={editTitle}
                onChange={e => setEditTitle(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="edit-desc">Mô tả</label>
              <textarea
                id="edit-desc"
                value={editDesc}
                onChange={e => setEditDesc(e.target.value)}
              />
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setShowEditModal(false)}>Hủy</button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={async () => {
                  await updatePhoto()
                  setShowEditModal(false)
                }}
              >
                Lưu
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedPhoto && (
        <div className="modal-overlay" role="presentation" onClick={() => setSelectedPhoto(null)}>
          <div className="modal-panel" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
            <h3>Chi tiết ảnh</h3>
            <img
              className="modal-detail-img"
              src={API + "/" + selectedPhoto.image_url}
              alt={selectedPhoto.title}
            />
            <div className="modal-detail-meta">
              <p><strong>Tên</strong> {selectedPhoto.title}</p>
              <p><strong>Mô tả</strong> {selectedPhoto.description || "(Không có mô tả)"}</p>
              <p><strong>Tải lên lúc</strong> {formatUploadedAt(selectedPhoto.uploaded_at)}</p>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-primary" onClick={() => setSelectedPhoto(null)}>Đóng</button>
            </div>
          </div>
        </div>
      )}

      {showSearchModal && (
        <div className="modal-overlay" role="presentation" onClick={() => setShowSearchModal(false)}>
          <div className="modal-panel wide" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
            <h3>Tìm kiếm nâng cao</h3>
            <div className="search-row">
              <label htmlFor="search-q">Tìm theo tên hoặc mô tả</label>
              <input
                id="search-q"
                placeholder="Nhập từ khóa…"
                value={keyword}
                onChange={e => setKeyword(e.target.value)}
              />
            </div>
            <div className="search-row">
              <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--text-muted)", display: "block", marginBottom: "8px" }}>Khoảng thời gian</span>
              <div className="search-dates">
                <div className="date-line">
                  <label htmlFor="from-d">Từ ngày</label>
                  <input
                    id="from-d"
                    type="date"
                    value={fromDate}
                    onChange={e => setFromDate(e.target.value)}
                  />
                </div>
                <div className="date-line">
                  <label htmlFor="to-d">Đến ngày</label>
                  <input
                    id="to-d"
                    type="date"
                    value={toDate}
                    onChange={e => setToDate(e.target.value)}
                  />
                </div>
              </div>
            </div>
            <div className="modal-actions-row">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => { searchPhotos(); setShowSearchModal(false); }}
              >
                Tìm kiếm
              </button>
              <button
                type="button"
                className="btn btn-toolbar"
                onClick={() => { resetSearch(); setShowSearchModal(false); }}
              >
                Đặt lại
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setShowSearchModal(false)}>Đóng</button>
            </div>
          </div>
        </div>
      )}

      {showUploadModal && (
        <div className="modal-overlay" role="presentation" onClick={() => setShowUploadModal(false)}>
          <div className="modal-panel" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
            <h3>Tải ảnh lên</h3>
            <form
              onSubmit={async (e) => {
                await upload(e)
                setShowUploadModal(false)
              }}
            >
              <div className="form-group">
                <label htmlFor="up-title">Tên</label>
                <input id="up-title" name="title" placeholder="Tên ảnh" />
              </div>
              <div className="form-group">
                <label htmlFor="up-desc">Mô tả</label>
                <input id="up-desc" name="description" placeholder="Mô tả ngắn" />
              </div>
              <div className="form-group">
                <label htmlFor="up-file">Tệp ảnh</label>
                <input id="up-file" type="file" name="file" required />
              </div>
              <div className="modal-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setShowUploadModal(false)}>Hủy</button>
                <button type="submit" className="btn btn-primary">Tải lên</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default App
