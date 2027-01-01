/**
 * Rekap dan Ekspor Hasil Ujian - khusus Admin.
 * Membaca view v_export_exam_results; tidak mengubah nilai sumber.
 */
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'
}[c]));
const fmt = value => value === null || value === undefined || value === ''
  ? '—' : new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(Number(value) || 0);
const dateFmt = value => {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('id-ID');
};

export function renderRekapHasilAdmin(target, {
  exams = [], results = [], selectedExamId = '', loading = false,
  errorMessage = '', onExamChange = () => {}, onRefresh = () => {}, onBack = () => {}
} = {}) {
  const el = typeof target === 'string' ? document.querySelector(target) : target;
  if (!el) return null;
  let rows = Array.isArray(results) ? [...results] : [];
  let classFilter = 'all';
  let search = '';

  const filtered = () => rows.filter(r => {
    const matchClass = classFilter === 'all' || (r.class_name || 'Tanpa kelas') === classFilter;
    const q = search.trim().toLocaleLowerCase('id-ID');
    const matchSearch = !q || [r.student_name, r.student_number, r.class_name]
      .some(v => String(v || '').toLocaleLowerCase('id-ID').includes(q));
    return matchClass && matchSearch;
  });

  const exportCsv = data => {
    if (!data.length) { alert('Tidak ada data hasil untuk diekspor.'); return; }
    const headers = ['No','NIS','Nama Peserta','Kelas','Ujian','Poin Pilihan Ganda','Poin Esai','Total Poin','Poin Maksimal','Nilai Akhir (0-100)','Status Esai','Status Pengumpulan','Waktu Finalisasi'];
    const cell = v => {
      let s = String(v ?? '');
      if (/^[=+@-]/.test(s)) s = "'" + s;
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g,'""') + '"' : s;
    };
    const body = data.map((r,i) => [
      i+1, r.student_number, r.student_name, r.class_name, r.exam_title,
      r.mcq_score, r.essay_score, r.total_score, r.max_score,
      r.essay_grading_status === 'Selesai' ? r.score_percentage : '',
      r.essay_grading_status, r.submission_type, dateFmt(r.finalized_at)
    ]);
    const csv = '\uFEFF' + [headers,...body].map(row => row.map(cell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], {type:'text/csv;charset=utf-8'}));
    const a = document.createElement('a');
    a.href = url;
    const exam = exams.find(x => String(x.id) === String(selectedExamId));
    const safe = String(exam?.title || 'Hasil_Ujian').replace(/[^a-z0-9_-]/gi,'_').slice(0,60);
    a.download = 'Rekap_Nilai_CBT_ASTS_' + safe + '.csv';
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  };

  const render = () => {
    const data = filtered();
    const complete = data.filter(r => r.essay_grading_status === 'Selesai' && r.score_percentage !== null);
    const scores = complete.map(r => Number(r.score_percentage)).filter(Number.isFinite);
    const avg = scores.length ? scores.reduce((a,b)=>a+b,0)/scores.length : null;
    const classes = [...new Set(rows.map(r => r.class_name || 'Tanpa kelas'))].sort((a,b)=>a.localeCompare(b,'id'));
    const exam = exams.find(x => String(x.id) === String(selectedExamId));
    const examOptions = exams.map(x => {
      const label = [x.title || x.name || 'Ujian', x.subject_name, x.academic_year_name, x.semester, x.status === 'archived' ? 'Diarsipkan' : ''].filter(Boolean).join(' · ');
      return '<option value="'+esc(x.id)+'" '+(String(x.id)===String(selectedExamId)?'selected':'')+'>'+esc(label)+'</option>';
    }).join('');
    const classOptions = classes.map(x => '<option value="'+esc(x)+'" '+(x===classFilter?'selected':'')+'>'+esc(x)+'</option>').join('');
    const table = data.length ? data.map((r,i) => {
      const finalReady = r.essay_grading_status === 'Selesai';
      return '<tr><td>'+(i+1)+'</td><td><strong>'+esc(r.student_name)+'</strong><small>'+esc(r.student_number)+'</small></td><td>'+esc(r.class_name || '—')+'</td><td>'+fmt(r.mcq_score)+'</td><td>'+fmt(r.essay_score)+'</td><td>'+fmt(r.total_score)+'</td><td>'+fmt(r.max_score)+'</td><td><strong>'+(finalReady?fmt(r.score_percentage):'Menunggu koreksi')+'</strong></td><td>'+esc(r.essay_grading_status || 'Belum diketahui')+'</td><td>'+esc(r.submission_type || '—')+'</td></tr>';
    }).join('') : '<tr><td colspan="10" class="cbt-analysis-empty-cell">Belum ada hasil yang dapat ditampilkan untuk ujian ini.</td></tr>';

    el.innerHTML = `
      <section class="cbt-analysis-page">
        <header class="cbt-analysis-header">
          <div><button class="cbt-unified-back" data-action="back" type="button"><span aria-hidden="true">←</span> Kembali</button>
            <h1>Rekap Hasil Ujian</h1>
            <p>Rekap nilai peserta dan ekspor laporan khusus Administrator.</p>
          </div>
          <div class="cbt-analysis-header-actions">
            <button class="cbt-analysis-refresh" data-action="refresh">↻ Muat Ulang</button>
            <button class="cbt-analysis-export" data-action="export">↓ Ekspor CSV (Excel)</button>
            <button class="cbt-analysis-print" data-action="print">⎙ Cetak</button>
          </div>
        </header>
        <div class="cbt-analysis-filters">
          <select id="admin-result-exam" aria-label="Pilih ujian"><option value="">Pilih ujian</option>${examOptions}</select>
          <select id="admin-result-class" aria-label="Filter kelas"><option value="all">Semua Kelas</option>${classOptions}</select>
          <input id="admin-result-search" type="search" placeholder="Cari nama atau NIS..." value="${esc(search)}">
        </div>
        ${errorMessage ? '<div class="cbt-analysis-panel" role="alert">'+esc(errorMessage)+'</div>' : ''}
        ${loading ? '<div class="cbt-analysis-panel">Memuat rekap hasil ujian…</div>' : ''}
        <div class="cbt-analysis-stats">
          <article class="cbt-analysis-stat"><span>Peserta Mengumpulkan</span><strong>${fmt(data.length)}</strong><small>Hasil pada filter aktif</small></article>
          <article class="cbt-analysis-stat"><span>Nilai Final</span><strong>${fmt(scores.length)}</strong><small>Esai sudah selesai dinilai</small></article>
          <article class="cbt-analysis-stat"><span>Rata-rata Nilai</span><strong>${avg === null ? '—' : fmt(avg)}</strong><small>Skala 0–100</small></article>
          <article class="cbt-analysis-stat"><span>Menunggu Koreksi</span><strong>${fmt(data.filter(r=>r.essay_grading_status!=='Selesai').length)}</strong><small>Nilai belum final</small></article>
        </div>
        <section class="cbt-analysis-panel cbt-analysis-table-panel">
          <div class="cbt-analysis-panel-heading"><div><h2>${esc(exam?.title || 'Pilih ujian')}</h2><p>Menampilkan ${fmt(data.length)} hasil peserta. Nilai akhir hanya ditampilkan setelah penilaian esai selesai.</p></div></div>
          <div class="cbt-analysis-table-wrap"><table class="cbt-analysis-table"><thead><tr><th>No</th><th>Peserta / NIS</th><th>Kelas</th><th>Poin PG</th><th>Poin Esai</th><th>Total Poin</th><th>Poin Maksimal</th><th>Nilai Akhir (0–100)</th><th>Status Esai</th><th>Pengumpulan</th></tr></thead><tbody>${table}</tbody></table></div>
        </section>
        <p class="cbt-analysis-print-meta">CBT ASTS · SMK Muhammadiyah 3 Wates · ${esc(new Date().toLocaleString('id-ID'))}</p>
      </section>`;
    el.querySelector('#admin-result-exam')?.addEventListener('change', e => onExamChange(e.target.value));
    el.querySelector('#admin-result-class')?.addEventListener('change', e => { classFilter=e.target.value; render(); });
    el.querySelector('#admin-result-search')?.addEventListener('input', e => {
      const start=e.target.selectionStart; search=e.target.value; render();
      const input=el.querySelector('#admin-result-search'); input?.focus(); input?.setSelectionRange(start,start);
    });
  };
  el.addEventListener('click', clickHandler);
  function clickHandler(e) {
    const b=e.target.closest('[data-action]'); if(!b || !el.contains(b)) return;
    if(b.dataset.action==='back') onBack();
    if(b.dataset.action==='refresh') onRefresh();
    if(b.dataset.action==='export') exportCsv(filtered());
    if(b.dataset.action==='print' && !e.__cbtPrintHandled) {
      // Cegah listener ganda membuka dialog cetak berulang untuk klik yang sama.
      e.__cbtPrintHandled = true;
      window.print();
    }
  }
  render();
  return { update(next={}) { if(Array.isArray(next.results)) rows=[...next.results]; if(typeof next.loading==='boolean') loading=next.loading; if(typeof next.errorMessage==='string') errorMessage=next.errorMessage; render(); }, destroy(){el.removeEventListener('click',clickHandler);el.replaceChildren();} };
}
