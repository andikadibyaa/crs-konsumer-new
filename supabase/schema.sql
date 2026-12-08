-- Jalankan sekali di Supabase → SQL Editor.
create table if not exists public.crs_log (
  id               bigint generated always as identity primary key,
  id_perhitungan   text unique,
  created_at       timestamptz not null default now(),
  kode_produk      text not null,
  nama_rm          text, pn_rm text not null, hp_rm text,
  unit_kerja       text, kantor_cabang text, kantor_wilayah text,
  nama_debitur     text, nik text not null, cif text, hp_debitur text, kode_uker text,
  plafond          numeric,
  perhitungan_ke   int not null,
  total_score      numeric(14,4),
  risk_grade       text, deskripsi_risiko text, hasil_putusan text, versi_model text,
  detail           jsonb   -- { tanggal_acuan, input, turunan, skor: [{kode,label,nilai,bin,skor}] }
);
create index if not exists crs_log_counter_idx on public.crs_log (pn_rm, nik, kode_produk);

-- Tabel hanya bisa diakses server (service role). Tidak ada policy = tertutup untuk publik.
alter table public.crs_log enable row level security;

-- Insert atomik + counter "perhitungan ke-n" per PN RM + NIK + produk.
create or replace function public.crs_insert(p jsonb)
returns table (id bigint, id_perhitungan text, perhitungan_ke int, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare n int; new_id bigint; idp text; ts timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext((p->>'pn_rm') || '|' || (p->>'nik') || '|' || (p->>'kode_produk')));
  select count(*) + 1 into n from crs_log l
   where l.pn_rm = p->>'pn_rm' and l.nik = p->>'nik' and l.kode_produk = p->>'kode_produk';
  insert into crs_log (kode_produk, nama_rm, pn_rm, hp_rm, unit_kerja, kantor_cabang, kantor_wilayah,
    nama_debitur, nik, cif, hp_debitur, kode_uker, plafond, perhitungan_ke, total_score, risk_grade,
    deskripsi_risiko, hasil_putusan, versi_model, detail)
  values (p->>'kode_produk', p->>'nama_rm', p->>'pn_rm', p->>'hp_rm', p->>'unit_kerja', p->>'kantor_cabang', p->>'kantor_wilayah',
    p->>'nama_debitur', p->>'nik', p->>'cif', p->>'hp_debitur', p->>'kode_uker', (p->>'plafond')::numeric, n,
    (p->>'total_score')::numeric, p->>'risk_grade', p->>'deskripsi_risiko', p->>'hasil_putusan', p->>'versi_model', p->'detail')
  returning crs_log.id, crs_log.created_at into new_id, ts;
  idp := 'CRS-' || (p->>'kode_produk') || '-' || to_char(ts at time zone 'Asia/Jakarta', 'YYYYMMDD') || '-' || lpad(new_id::text, 6, '0');
  update crs_log set id_perhitungan = idp where crs_log.id = new_id;
  return query select new_id, idp, n, ts;
end $$;
revoke all on function public.crs_insert(jsonb) from public, anon, authenticated;

-- View siap-ekspor ke Excel (Table Editor → crs_log_excel → Export CSV)
create or replace view public.crs_log_excel with (security_invoker = true) as
select id_perhitungan, (created_at at time zone 'Asia/Jakarta') as waktu_wib, kode_produk,
       nama_rm, pn_rm, hp_rm, unit_kerja, kantor_cabang, kantor_wilayah,
       nama_debitur, nik, cif, hp_debitur, kode_uker, plafond, perhitungan_ke,
       total_score, risk_grade, deskripsi_risiko, hasil_putusan, versi_model,
       (select string_agg((d->>'kode') || '=' || (d->>'nilai') || ' → ' || (d->>'bin') || ' [' || (d->>'skor') || ']', '; ')
          from jsonb_array_elements(coalesce(detail->'skor', '[]'::jsonb)) d) as rincian_parameter,
       detail->>'tanggal_acuan' as tanggal_acuan
from public.crs_log order by id desc;
