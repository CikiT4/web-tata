# Garuda Futsal Club — Web + PostgreSQL

## Cara menjalankan
1. Install Node.js 18+ dan PostgreSQL.
2. Buat database kosong: `createdb klub_olahraga`
3. `cp .env.example .env` lalu isi PGPASSWORD (dan PG* lain jika perlu).
4. `npm install`
5. `npm run db:setup` (mengisi skema + data dari db/klub_olahraga.sql; PERINGATAN: menghapus schema public di database tujuan)
6. `npm start` lalu buka http://localhost:3000

## Akun demo (password: garuda2026)
- Admin: budi@garuda.test
- Pelatih: andi@garuda.test
- Atlet: rizky@garuda.test atau dimas@garuda.test
