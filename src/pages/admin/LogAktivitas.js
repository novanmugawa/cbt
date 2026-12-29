const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
const dateLabel = value => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '-' : new Intl.DateTimeFormat('id-ID', {
        dateStyle: 'medium', timeStyle: 'short'
    }).format(date);
};
let auditPageCleanup = null;
const roleLabel = role => ({admin:'Administrator',teacher:'Guru',proctor:'Proktor',student:'Peserta'}[role] || role || '-');

export function renderLogAktivitas(target, { profiles = [], onLoad, onBack } = {}) {
    if (!target) return;
    if (auditPageCleanup) auditPageCleanup();
    let rows = [];
    let page = 0;
    const pageSize = 50;
    let total = 0;
    let busy = false;
    const filters = { search:'', role:'all', actor:'all', from:'', to:'' };

    target.innerHTML = `
      <section class="cbt-audit-page">
        <header class="cbt-audit-header">
          <div>
            <button type="button" class="cbt-unified-back" data-action="back">← Kembali</button>
            <span class="welcome-label">ADMINISTRATOR</span>
            <h1>Log Aktivitas</h1>
            <p>Riwayat tindakan pengguna dan aktivitas penting dalam sistem CBT ASTS.</p>
          </div>
          <button type="button" class="cbt-audit-refresh" data-action="refresh">↻ Refresh</button>
        </header>
        <div class="cbt-audit-notice"><strong>Catatan audit terlindungi.</strong> Data hanya dapat dibaca Admin dan tidak menyediakan fungsi ubah atau hapus.</div>
        <form class="cbt-audit-filters" id="audit-filter-form">
          <label>Pencarian
            <input name="search" placeholder="Cari jenis aktivitas..." />
          </label>
          <label>Peran
            <select name="role">
              <option value="all">Semua peran</option>
              <option value="admin">Administrator</option><option value="teacher">Guru</option>
              <option value="proctor">Proktor</option><option value="student">Peserta</option>
            </select>
          </label>
          <label>Pengguna
            <select name="actor"><option value="all">Semua pengguna</option>
              ${profiles.map(p => `<option value="${esc(p.id)}">${esc(p.full_name || p.username || p.id)}</option>`).join('')}
            </select>
          </label>
          <label>Dari tanggal <input type="date" name="from" /></label>
          <label>Sampai tanggal <input type="date" name="to" /></label>
          <div class="cbt-audit-filter-actions">
            <button class="cbt-audit-primary" type="submit">Terapkan Filter</button>
            <button class="cbt-audit-secondary" type="button" data-action="reset">Reset</button>
          </div>
        </form>
        <div class="cbt-audit-summary"><strong id="audit-total">0</strong><span>aktivitas ditemukan</span></div>
        <div class="cbt-audit-table-wrap">
          <table class="cbt-audit-table">
            <thead><tr><th>Waktu</th><th>Pengguna</th><th>Peran</th><th>Aktivitas</th><th>Objek</th><th>Detail</th></tr></thead>
            <tbody id="audit-rows"><tr><td colspan="6">Memuat data...</td></tr></tbody>
          </table>
        </div>
        <div class="cbt-audit-pagination">
          <button type="button" data-action="prev">← Sebelumnya</button>
          <span id="audit-page-label">Halaman 1</span>
          <button type="button" data-action="next">Berikutnya →</button>
        </div>
        <div id="audit-detail" class="cbt-audit-detail" hidden></div>
      </section>`;

    const form = target.querySelector('#audit-filter-form');
    const tbody = target.querySelector('#audit-rows');
    const detail = target.querySelector('#audit-detail');
    const load = async () => {
        if (busy) return;
        busy = true;
        tbody.innerHTML = '<tr><td colspan="6">Memuat data...</td></tr>';
        try {
            const result = await onLoad?.({ ...filters, limit:pageSize, offset:page * pageSize });
            if (!result?.success) throw new Error(result?.message || 'Gagal mengambil log aktivitas.');
            rows = result.data || [];
            total = Number(result.count || 0);
            target.querySelector('#audit-total').textContent = new Intl.NumberFormat('id-ID').format(total);
            target.querySelector('#audit-page-label').textContent = `Halaman ${page + 1} dari ${Math.max(1, Math.ceil(total / pageSize))}`;
            tbody.innerHTML = rows.length ? rows.map((item, index) => {
                const profile = profiles.find(p => p.id === item.actor_profile_id);
                return `<tr>
                  <td>${esc(dateLabel(item.created_at))}</td>
                  <td>${esc(profile?.full_name || profile?.username || 'Pengguna tidak tersedia')}</td>
                  <td>${esc(roleLabel(profile?.role))}</td>
                  <td><strong>${esc(String(item.action || '').replace(/[_-]+/g,' '))}</strong></td>
                  <td>${esc(item.entity_table || '-')}<small>${esc(item.entity_id || '')}</small></td>
                  <td><button type="button" class="cbt-audit-detail-btn" data-detail="${index}">Lihat detail</button></td>
                </tr>`;
            }).join('') : '<tr><td colspan="6">Tidak ada aktivitas sesuai filter.</td></tr>';
            target.querySelector('[data-action="prev"]').disabled = page === 0;
            target.querySelector('[data-action="next"]').disabled = (page + 1) * pageSize >= total;
            detail.hidden = true;
        } catch (error) {
            tbody.innerHTML = `<tr><td colspan="6">${esc(error.message || 'Gagal memuat data.')}</td></tr>`;
        } finally { busy = false; }
    };
    form.addEventListener('submit', event => {
        event.preventDefault();
        const data = new FormData(form);
        Object.assign(filters, {
            search:String(data.get('search') || '').trim(),
            role:String(data.get('role') || 'all'),
            actor:String(data.get('actor') || 'all'),
            from:String(data.get('from') || ''),
            to:String(data.get('to') || '')
        });
        page = 0;
        load();
    });
    const clickHandler = event => {
        const button = event.target.closest('[data-action], [data-detail]');
        if (!button) return;
        if (button.dataset.action === 'back') onBack?.();
        if (button.dataset.action === 'refresh') load();
        if (button.dataset.action === 'close-detail') detail.hidden = true;
        if (button.dataset.action === 'prev' && page > 0) { page--; load(); }
        if (button.dataset.action === 'next' && (page + 1) * pageSize < total) { page++; load(); }
        if (button.dataset.action === 'reset') { form.reset(); Object.assign(filters,{search:'',role:'all',actor:'all',from:'',to:''}); page=0; load(); }
        if (button.dataset.detail !== undefined) {
            const item = rows[Number(button.dataset.detail)];
            if (item) {
                detail.hidden = false;
                detail.innerHTML = `<div><strong>Detail aktivitas</strong><button type="button" data-action="close-detail">Tutup</button></div><pre>${esc(JSON.stringify(item.details || {}, null, 2))}</pre>`;
            }
        }
        if (button.dataset.action === 'close-detail') detail.hidden = true;
    };
    target.addEventListener('click', clickHandler);
    auditPageCleanup = () => target.removeEventListener('click', clickHandler);
    load();
}
