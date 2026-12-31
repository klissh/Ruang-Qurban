# Ruang Qurban

A multi-tenant web app for mosque committees who run *qurban*, the yearly sacrifice and meat distribution of Eid al-Adha. It follows each animal from registration and payment to slaughter, packing, and delivery, and gives every family a code to track their own animal.

Built with Next.js 16, React 19, TypeScript, Supabase (PostgreSQL, Auth, Storage), and Tailwind CSS 4. The interface is in Indonesian.

Part of my portfolio: [mukhlish.com](https://mukhlish.com)

![Ruang Qurban landing page](app/opengraph-image.png)

## The problem

On the day itself, a committee handles many animals and many more recipients at the same time. The lists usually live in paper, spreadsheets, and chat groups, so the same questions keep coming back: Has this family paid? Which animal is next? Whose bag is this? Did the courier deliver it?

## The solution

Each mosque gets its own workspace. Volunteers update one shared record from their phones, with permissions that match their job. Families open a public page with a code and see the current stage without having to ask the committee.

### Try the demo

The landing page has a one-click demo. It signs the visitor in as an anonymous Supabase user and attaches that user to a sample mosque with a read-only role. There is no shared demo password, and the database itself rejects every write. The tracking code `DEMO-2026` works without signing in.

## Features

| Area | What it does |
| --- | --- |
| Registration | Public form at `/daftar/[slug]` for one person or a group: up to 7 names for a cow, one name for a goat. Families can upload a transfer receipt or register first and pay later. The treasurer approves or rejects each entry, and an approved group always stays together on one cow. |
| Registration settings | Each mosque turns packages on or off and sets its own prices, bank account, meat portions, schedule, and up to 3 WhatsApp contacts. A shared cow is priced per person. An entrusted animal is a flat fee per animal, however many names it carries. |
| Special requests | Families pick from the mosque's own list (legs, tail, boneless) for each name, never free text. Each part has a quota per animal. Requests over the quota wait in a first-come queue, and the committee can fill them with spare parts from other shared cows, never from entrusted ones. |
| Payments | Amount due, amount paid, status, and who verified it. Unpaid balances are not hidden by someone else's overpayment. |
| Animal check-in | Confirms each arriving animal, flags wrong deliveries, and records whether the name tag is attached. |
| Slaughter stations | 10 stages from *Registered* to *Ready for distribution*, a checklist of animal parts, and a QR scanner that opens the right animal or bag. |
| Participant numbers | Permanent numbers such as `SAPI-A01-3` that never shift once printed. A number is released only when its participant is removed or moved. |
| Delivery | Courier claims with a conflict check: when two couriers claim the same bag, only the first claim is saved. Failed deliveries keep their reason. |
| Tracking | Public page at `/tracking`. The code on the registration receipt works from the first day until the meat is delivered, without exposing phone numbers, addresses, or payments. |
| Import and export | Excel and CSV import validated with Zod on the server, and an Excel report for the mosque board. |
| Printing | PVC labels, animal tags, slaughter sheets, and name lists for the mosque caretaker (*marbot*). Labels and tags carry QR codes. |
| Notifications | Optional WhatsApp messages through Fonnte. |
| Archive | Each year is a separate period. Closed years stay readable. |
| Roles | Custom roles with *full*, *view only*, or *no access* per module. |

## Architecture

```mermaid
flowchart LR
  F[Family] -->|/tracking, /daftar| N[Next.js on Vercel]
  C[Committee] -->|/w/slug| N
  V[Demo visitor] -->|anonymous session| N
  N -->|user session, RLS applies| P[(Supabase PostgreSQL)]
  N -->|service role, server only| P
  N -->|private uploads, signed URLs| S[(Supabase Storage)]
  N -->|optional| W[Fonnte WhatsApp API]
```

Decisions worth reading in the code:

- **Tenant isolation lives in the database.** Every table has Row Level Security, so a missing filter in the app does not expose another mosque. The app checks the same permissions again in [`lib/access.ts`](lib/access.ts) to give clear errors.
- **Multi-step changes are database functions.** Approving a registration, swapping goats, and archiving a year each run in a single transaction.
- **Group payments add up exactly.** The flat fee of an entrusted cow is recorded once, on the first name. Other payments are split evenly and the remainder goes to the first name, so the report never counts the same money twice.
- **The service role stays on the server.** It is used only where there is no committee session, or where a signed-in user must not have direct access, such as receipt photos.
- **Demo writes are blocked by restrictive policies.** They apply even if someone loosens the demo role by mistake.
- **Uploads are identified by their content.** Receipt photos are compressed in the browser and stored in a private bucket. The server reads the first bytes instead of trusting the file name, so SVG and HTML files are refused.
- **Heavy libraries load on demand.** The QR scanner, the QR generator, and the printing tools are not part of the first page load.

### Database migrations

| File | Adds |
| --- | --- |
| `001_initial_schema` | Mosques, profiles, animals, participants, status log |
| `002_pengantaran_dan_status_perluasan` | Delivery tracking and more stages |
| `003_periode_arsip`, `003b_fix_kode_uniqueness` | Yearly periods, archive, codes unique per period |
| `004_workspace_saas` | Workspace addresses and member management |
| `005_custom_roles` | Custom roles |
| `006_kurir_gagal_diantar`, `007_keterangan_gagal` | Couriers, failed deliveries and their reasons |
| `008_hardening` | Rewritten RLS policies, permission checks, and grants |
| `009_buat_workspace` | Atomic workspace creation at sign-up |
| `010_fondasi_lapangan` | Check-in, permanent participant numbers, field integrity rules |
| `011_station_dan_qr` | Part checklist, packing, QR tokens |
| `012_pendaftaran_dan_bayar` | Public registration queue and payments |
| `013_demo_workspace` | Read-only demo workspace for anonymous visitors |
| `014_pendaftaran_rombongan` | Group registration, flat fees, packages, bank account and committee contacts |
| `015_penomoran_dan_kuota_permintaan` | Reuse of the lowest free animal number, request catalog, per-animal quotas and the surplus queue |
| `016_porsi_per_paket` | Meat share shown for each package |
| `017_unified_tracking_code_dan_keamanan` | One code for the receipt and tracking, cryptographic code generator, and the lockout for code guessing |
| `018_penyatuan_kode_lacak_penuh` | Every approval keeps the receipt code as the animal code, also for an empty cow that already exists |
| `019_hardening_pembukuan_dan_keamanan` | Atomic delete for people and animals (a Sapi B bill moves to the next person), move guards, price snapshot per registration, idempotency key, waiting list promotion when a quota goes up, and a much faster surplus allocation |
| `020_paket_dinamis_abcd_dan_kustom` | Qurban packages as data: four default packages (A to D), up to eight custom ones (E to Z) built on four fixed patterns, and database guards for packages that are in use |

### Tracking security

- New codes look like `XXXX-XXXX-XXXX`: 12 characters from a 30-character alphabet, drawn from a cryptographic generator (about 59 bits). Older `XXXX-XXXX` and `DFT-XXXX-XXXX` codes keep working.
- An animal takes the code from the receipt of its first registration. Families who join that cow later keep their own code, which opens the same cow. The tracking answer never contains the animal's stored code, so one family never sees another family's code.
- 15 wrong codes in 10 minutes lock an IP address out for 15 minutes. The counter lives in Postgres and stores only a keyed hash of the address.
- Every unknown code gets the same answer. Responses carry no phone number, address, payment, rejection reason, QR token, or internal id, and are never cached or indexed.

## Run it locally

You need Node.js 24 or later and a new, empty Supabase project.

1. Clone the repository and install the packages.

   ```bash
   git clone https://github.com/klissh/Ruang-Qurban.git
   cd Ruang-Qurban
   npm install
   ```

2. In the Supabase SQL Editor, run these files in order:
   1. [`supabase/RUANG_QURBAN_BOOTSTRAP.sql`](supabase/RUANG_QURBAN_BOOTSTRAP.sql), all migrations in one transaction
   2. [`supabase/storage_bukti_transfer.sql`](supabase/storage_bukti_transfer.sql), the private bucket for receipts
   3. [`supabase/seed_demo.sql`](supabase/seed_demo.sql), optional sample data for the demo

   For an existing database, run only the files in `supabase/migrations` that it does not have yet.

3. In Supabase Authentication, add `http://localhost:3000/auth/callback` to the redirect URLs. For the demo, also turn on **Allow anonymous sign-ins**. The email templates are in `supabase/templates`.

4. Copy `.env.local.example` to `.env.local` and fill it in.

   | Variable | Use |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public key, limited by RLS |
   | `SUPABASE_SERVICE_ROLE_KEY` | Secret, server only |
   | `NEXT_PUBLIC_BASE_URL` | Public address used in WhatsApp tracking links |
   | `FONNTE_TOKEN` | Optional. Without it, no WhatsApp messages are sent |

5. Start the app and open <http://localhost:3000>.

   ```bash
   npm run dev
   ```

## Checks

```bash
npm test            # unit tests for the field, import, payment, QR, and message rules
npx tsc --noEmit    # types
npm run lint        # ESLint
npm run build       # production build
```

## Known limits

- The general request limit on public endpoints is kept in memory per server instance. Heavy abuse needs a firewall rule.
- The tracking lockout counts per IP address, so people behind one shared network can be locked out together for 15 minutes.
- Supabase does not remove anonymous users automatically. Running `seed_demo.sql` again resets the sample data and deletes demo visitors older than one day.
