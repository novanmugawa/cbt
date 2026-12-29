let roomPageCleanup = null;
const roomEsc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;" }[c]));
const roomNum = value => new Intl.NumberFormat("id-ID").format(Number(value) || 0);

export function renderManajemenRuang(target, { data, onAction, onBack = () => {} }) {
  if (roomPageCleanup) roomPageCleanup();
  const state = {
    rooms: data.rooms || [], students: data.students || [],
    proctors: data.proctors || [], assignments: data.assignments || []
  };
  target.innerHTML = `
    <section class="cbt-class-page">
      <header class="cbt-class-page-header">
        <div><button class="cbt-class-back cbt-unified-back" data-action="back">← Kembali</button>
          <span class="cbt-class-eyebrow">ADMINISTRASI SEKOLAH</span><h1>Manajemen Ruang Ujian</h1>
          <p>Buat ruang, atur kapasitas, tempatkan peserta, dan tugaskan Proktor.</p></div>
        <div class="cbt-class-header-actions">
          <button class="cbt-class-btn secondary" data-action="refresh">↻ Refresh</button>
          <button class="cbt-class-btn primary" data-action="add">+ Tambah Ruang</button>
        </div>
      </header>
      <div class="cbt-class-summary">
        <div class="cbt-class-summary-card"><span>Total Ruang</span><strong id="room-total">0</strong><small>Seluruh ruang terdaftar</small></div>
        <div class="cbt-class-summary-card"><span>Ruang Aktif</span><strong id="room-active">0</strong><small>Dapat digunakan</small></div>
        <div class="cbt-class-summary-card"><span>Peserta Ditempatkan</span><strong id="room-placed">0</strong><small>Siswa aktif dalam ruang</small></div>
        <div class="cbt-class-summary-card"><span>Belum Ditempatkan</span><strong id="room-unplaced">0</strong><small>Perlu ditentukan ruangnya</small></div>
      </div>
      <div class="cbt-class-panel">
        <div class="cbt-class-panel-heading"><div><h2>Daftar Ruang</h2><p>Kelola ruang dan penanggung jawab pengawasan.</p></div></div>
        <div class="cbt-class-table-wrap"><table class="cbt-class-table">
          <thead><tr><th>Nama Ruang</th><th>Lokasi</th><th>Peserta</th><th>Kapasitas</th><th>Proktor</th><th>Status</th><th style="min-width:460px;width:460px">Aksi</th></tr></thead>
          <tbody id="room-rows"></tbody>
        </table></div>
        <div id="room-mobile-list" class="cbt-class-mobile-list"></div>
      </div>
      <div class="cbt-class-panel" style="margin-top:18px">
        <div class="cbt-class-panel-heading"><div><h2>Penempatan Peserta</h2><p>Pilih ruang untuk setiap siswa aktif. Kapasitas ruang divalidasi oleh server.</p></div></div>
        <div class="cbt-class-table-wrap"><table class="cbt-class-table">
          <thead><tr><th>Nama Peserta</th><th>NIS</th><th>Kelas</th><th>Ruang Saat Ini</th><th>Ubah Ruang</th></tr></thead>
          <tbody id="room-students"></tbody>
        </table></div>
      </div>
      <div id="room-modal-container"></div>
    </section>`;
  const rows = target.querySelector("#room-rows");
  const students = target.querySelector("#room-students");
  const modal = target.querySelector("#room-modal-container");
  const roomCount = id => state.students.filter(s => s.room_id === id).length;
  const assignedProctors = id => state.assignments.filter(a => a.room_id === id);
  const roomOptions = selected => state.rooms.filter(r => r.is_active).map(r =>
    `<option value="${roomEsc(r.id)}" ${r.id === selected ? "selected" : ""}>${roomEsc(r.name)}</option>`).join("");
  const render = () => {
    target.querySelector("#room-total").textContent = roomNum(state.rooms.length);
    target.querySelector("#room-active").textContent = roomNum(state.rooms.filter(r=>r.is_active).length);
    target.querySelector("#room-placed").textContent = roomNum(state.students.filter(s=>s.room_id).length);
    target.querySelector("#room-unplaced").textContent = roomNum(state.students.filter(s=>!s.room_id).length);
    const actionButtonStyle = "display:inline-flex!important;flex:0 0 auto!important;align-items:center;justify-content:center;gap:6px;box-sizing:border-box;margin:0!important;min-width:max-content;min-height:36px;padding:8px 11px;border:1px solid #cbd5e1;border-radius:8px;background:#ffffff;color:#334155;font-size:12px;font-weight:700;line-height:1.2;white-space:nowrap!important;text-align:center;cursor:pointer;box-shadow:0 1px 2px rgba(15,23,42,.06)";
    const actionIcon = (path) => `<svg aria-hidden="true" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex:none">${path}</svg>`;
    const roomActions = r => `<div class="cbt-class-actions" style="display:flex!important;flex-direction:row!important;flex-wrap:nowrap!important;align-items:center!important;justify-content:flex-start!important;gap:8px!important;width:max-content!important;min-width:440px;padding:6px 2px">
      <button type="button" style="${actionButtonStyle};background:#eff6ff;border-color:#bfdbfe;color:#1d4ed8" data-action="proctor" data-id="${roomEsc(r.id)}">${actionIcon('<circle cx="9" cy="8" r="3"/><path d="M3 20v-1a6 6 0 0 1 12 0v1"/><path d="M16 11a3 3 0 0 0 0-6"/><path d="M18 14a5 5 0 0 1 3 5v1"/>')}<span>Proktor</span></button>
      <button type="button" style="${actionButtonStyle}" data-action="edit" data-id="${roomEsc(r.id)}">${actionIcon('<path d="m16 4 4 4L9 19l-5 1 1-5Z"/><path d="m14 6 4 4"/>')}<span>Edit</span></button>
      <button type="button" style="${actionButtonStyle};background:#fff7ed;border-color:#fed7aa;color:#9a3412" data-action="status" data-id="${roomEsc(r.id)}">${actionIcon(r.is_active?'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>':'<path d="M12 2v10"/><path d="M5.6 5.6a9 9 0 1 0 12.8 0"/>')}<span>${r.is_active?"Nonaktifkan":"Aktifkan"}</span></button>
      <button type="button" style="${actionButtonStyle};background:#fef2f2;border-color:#fecaca;color:#b91c1c" data-action="delete" data-id="${roomEsc(r.id)}">${actionIcon('<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/>')}<span>Hapus</span></button>
    </div>`;
    rows.innerHTML = state.rooms.length ? state.rooms.map(r => {
      const ps = assignedProctors(r.id);
      const count = roomCount(r.id);
      return `<tr><td><strong>${roomEsc(r.name)}</strong></td><td>${roomEsc(r.location_note || "-")}</td>
        <td>${roomNum(count)}</td><td>${roomNum(r.capacity)}</td>
        <td>${ps.length ? ps.map(p=>roomEsc(p.profiles?.full_name || p.profiles?.username || "Proktor")).join(", ") : '<span style="color:#b45309">Belum ditugaskan</span>'}</td>
        <td><span class="cbt-class-status ${r.is_active?"active":"inactive"}">${r.is_active?"Aktif":"Nonaktif"}</span></td>
        <td style="min-width:460px;width:460px;white-space:nowrap">${roomActions(r)}</td></tr>`;
    }).join("") : '<tr><td colspan="7" class="cbt-class-empty">Belum ada ruang ujian. Klik Tambah Ruang untuk membuat ruang pertama.</td></tr>';
    const mobileList = target.querySelector("#room-mobile-list");
    if (mobileList) mobileList.innerHTML = state.rooms.length ? state.rooms.map(r => {
      const ps = assignedProctors(r.id);
      return `<article class="cbt-class-panel" style="margin:0 0 12px;padding:14px">
        <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start">
          <div><strong>${roomEsc(r.name)}</strong><div style="font-size:13px;color:var(--text-muted,#64748b);margin-top:4px">${roomEsc(r.location_note || "Lokasi belum diisi")}</div></div>
          <span class="cbt-class-status ${r.is_active?"active":"inactive"}">${r.is_active?"Aktif":"Nonaktif"}</span>
        </div>
        <div style="font-size:13px;margin:10px 0">Peserta: <strong>${roomNum(roomCount(r.id))}/${roomNum(r.capacity)}</strong><br>Proktor: <strong>${ps.length ? ps.map(p=>roomEsc(p.profiles?.full_name || p.profiles?.username || "Proktor")).join(", ") : "Belum ditugaskan"}</strong></div>
        ${roomActions(r)}
      </article>`;
    }).join("") : '<div class="cbt-class-empty">Belum ada ruang ujian. Klik Tambah Ruang untuk membuat ruang pertama.</div>';
    students.innerHTML = state.students.map(s => `<tr><td><strong>${roomEsc(s.profiles?.full_name || "-")}</strong></td>
      <td>${roomEsc(s.student_number || "-")}</td><td>${roomEsc(s.classes?.name || "-")}</td>
      <td>${roomEsc(state.rooms.find(r=>r.id===s.room_id)?.name || "Belum ditempatkan")}</td>
      <td><select data-action="student-room" data-id="${roomEsc(s.id)}"><option value="">Belum ditempatkan</option>${roomOptions(s.room_id)}</select></td></tr>`).join("");
  };
  const showRoomForm = room => {
    modal.innerHTML = `<div class="cbt-class-modal-backdrop" data-action="close"><div class="cbt-class-modal" role="dialog" aria-modal="true">
      <div class="cbt-class-modal-header"><div><span class="cbt-class-eyebrow">MANAJEMEN RUANG</span><h2>${room?"Edit Ruang":"Tambah Ruang Ujian"}</h2><p>Isi nama, lokasi, dan kapasitas ruang.</p></div>
      <button class="cbt-class-close" data-action="close">×</button></div>
      <form id="room-form"><div class="cbt-class-form-grid">
        <div class="cbt-class-form-group full"><label>Nama Ruang *</label><input name="name" required maxlength="100" value="${roomEsc(room?.name||"")}" placeholder="Contoh: Ruang Ujian 1"></div>
        <div class="cbt-class-form-group full"><label>Lokasi / Keterangan</label><input name="location_note" maxlength="200" value="${roomEsc(room?.location_note||"")}" placeholder="Contoh: Gedung A, Lantai 1"></div>
        <div class="cbt-class-form-group full"><label>Kapasitas Peserta *</label><input name="capacity" type="number" min="1" max="500" required value="${room?.capacity||40}"></div>
      </div><div class="cbt-class-modal-actions"><button type="button" class="cbt-class-btn secondary" data-action="close">Batal</button><button class="cbt-class-btn primary" type="submit">Simpan</button></div></form></div></div>`;
    modal.querySelector("#room-form").addEventListener("submit", async e => {
      e.preventDefault(); const fd = new FormData(e.currentTarget);
      const submit=e.currentTarget.querySelector('[type="submit"]'); submit.disabled=true; submit.textContent="Menyimpan...";
      try { await onAction(room?"update":"create",{room_id:room?.id,data:{name:fd.get("name"),location_note:fd.get("location_note")||null,capacity:Number(fd.get("capacity")),is_active:room?.is_active!==false}}); modal.innerHTML=""; }
      catch(err){ alert(err.message||"Gagal menyimpan ruang."); submit.disabled=false; submit.textContent="Simpan"; }
    });
  };
  const showProctorForm = room => {
    const selected = assignedProctors(room.id).map(a=>a.proctor_profile_id);
    modal.innerHTML = `<div class="cbt-class-modal-backdrop" data-action="close"><div class="cbt-class-modal" role="dialog" aria-modal="true">
      <div class="cbt-class-modal-header"><div><span class="cbt-class-eyebrow">PENGAWASAN UJIAN</span><h2>Penugasan Proktor</h2><p>${roomEsc(room.name)}</p></div><button class="cbt-class-close" data-action="close">×</button></div>
      <form id="proctor-form"><div class="cbt-class-form-group full"><label>Tambah Proktor</label><select name="proctor_id" required><option value="">Pilih akun Proktor</option>${state.proctors.filter(p=>!selected.includes(p.id)).map(p=>`<option value="${roomEsc(p.id)}">${roomEsc(p.full_name)} · ${roomEsc(p.username)}</option>`).join("")}</select></div>
      <div class="cbt-class-modal-actions"><button type="button" class="cbt-class-btn secondary" data-action="close">Tutup</button><button type="submit" class="cbt-class-btn primary">Tugaskan</button></div></form>
      <div style="padding:0 22px 20px"><strong>Proktor saat ini</strong>${selected.length?selected.map(id=>{const p=state.proctors.find(x=>x.id===id);return `<div style="display:flex;justify-content:space-between;padding:8px 0">${roomEsc(p?.full_name||"Proktor")} <button type="button" data-action="remove-proctor" data-room="${roomEsc(room.id)}" data-id="${roomEsc(id)}">Lepas</button></div>`}).join(""):"<p>Belum ada Proktor ditugaskan.</p>"}</div></div></div>`;
    modal.querySelector("#proctor-form").addEventListener("submit",async e=>{e.preventDefault();const id=new FormData(e.currentTarget).get("proctor_id");try{await onAction("assign_proctor",{room_id:room.id,proctor_id:id});}catch(err){alert(err.message||"Gagal menugaskan Proktor.");}});
  };
  const handleClick = async e => {
    const b=e.target.closest("[data-action]"); if(!b||!target.contains(b))return;
    const a=b.dataset.action,id=b.dataset.id,room=state.rooms.find(r=>r.id===id);
    try {
      if(a==="back")onBack();
      if(a==="refresh")await onAction("refresh",{});
      if(a==="add")showRoomForm(null);
      if(a==="edit"&&room)showRoomForm(room);
      if(a==="proctor"&&room)showProctorForm(room);
      if(a==="close"&&(e.target===b||b.classList.contains("cbt-class-close")))modal.innerHTML="";
      if(a==="status"&&room&&confirm(`${room.is_active?"Nonaktifkan":"Aktifkan"} ${room.name}?`))await onAction("set_status",{room_id:id,is_active:!room.is_active});
      if(a==="delete"&&room&&confirm(`Hapus ruang ${room.name}? Penghapusan hanya berhasil jika tidak ada siswa/Proktor yang terhubung.`))await onAction("delete",{room_id:id});
      if(a==="remove-proctor")await onAction("unassign_proctor",{room_id:b.dataset.room,proctor_id:id});
    } catch(err){alert(err.message||"Operasi gagal.");}
  };
  const handleChange = async e => {
    if(e.target.matches('[data-action="student-room"]')) {
      try {
        if(e.target.value) await onAction("assign_student",{student_id:e.target.dataset.id,room_id:e.target.value});
        else await onAction("unassign_student",{student_id:e.target.dataset.id});
      } catch(err){alert(err.message||"Gagal mengubah ruang siswa.");}
    }
  };
  target.addEventListener("click",handleClick); target.addEventListener("change",handleChange); render();
  roomPageCleanup=()=>{target.removeEventListener("click",handleClick);target.removeEventListener("change",handleChange);roomPageCleanup=null;};
}
export function destroyManajemenRuang(){if(roomPageCleanup)roomPageCleanup();}
