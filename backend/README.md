# VisitorsMS Backend — Foundation 1

Node.js + Express + MySQL API foundation for the VisitorsMS multi-tenant platform.
This package is the first backend milestone, not a production-ready release.

## Included

- MySQL initial schema for tenants, users, memberships, departments, households, invitations, visitor applications, vehicles, access passes, visit events and audit logs.
- Tenant-scoped JWT authentication and role checks.
- Host-created invitations with random, hashed registration tokens.
- Public visitor registration using an invitation token.
- Host approval/rejection, with access credentials issued only after approval.
- QR and PIN lookup endpoints for receptionist/security roles.
- Transactional check-in/check-out with visit events and audit records.
- Health endpoint and database migration/seed scripts.

## Requirements

- Node.js 20 or newer
- MySQL 8.0.16 or newer (recommended)
- npm

## 1. Create the database

In MySQL Workbench or the MySQL command line, run:

```sql
CREATE DATABASE visitorsms CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
```

Create a dedicated database user for the application in non-local environments. Do not use the MySQL root account for a deployed application.

## 2. Configure environment

Copy `.env.example` to `.env` in this backend folder. Update the database credentials and replace `JWT_SECRET` with a long, random secret (at least 32 characters). Set the bootstrap admin details to credentials you control. Never commit `.env` to source control or share it in chat.

For Windows Command Prompt:

```bat
copy .env.example .env
```

Edit `.env` using VS Code or Notepad.

## 3. Install and create the schema

```bash
npm install
npm run db:migrate
npm run db:seed
```

The seed command creates a Greenfield Estate tenant and an initial tenant administrator from the `BOOTSTRAP_*` variables. It does not create a production Super Admin account.

## 4. Start the API

```bash
npm run dev
```

Expected local address: `http://localhost:5000`.

Check the API and database connection:

```text
GET http://localhost:5000/api/health
```

## API endpoints in this foundation

| Method | Endpoint | Access |
|---|---|---|
| GET | `/api/health` | Public health check |
| POST | `/api/auth/login` | Public; email, password, tenantSlug |
| GET | `/api/auth/me` | Authenticated |
| POST | `/api/invitations` | Tenant admin, resident, employee |
| POST | `/api/visitor/registrations` | Public invitation-token registration |
| POST | `/api/visitor/application-status` | Public; reference + phone |
| GET | `/api/applications` | Authenticated tenant member |
| POST | `/api/applications/:applicationId/decision` | Host or tenant admin |
| POST | `/api/access/lookup-pin` | Tenant admin, receptionist, security |
| POST | `/api/access/lookup-qr` | Tenant admin, receptionist, security |
| POST | `/api/access/:applicationId/check-in` | Tenant admin, receptionist, security |
| POST | `/api/access/:applicationId/check-out` | Tenant admin, receptionist, security |

Authenticated requests use `Authorization: Bearer <accessToken>`.

## Important security and implementation notes

1. `tenant_id` is derived from the authenticated user's active membership; clients must never be allowed to choose a tenant ID for protected operations.
2. Tenant isolation must be preserved in every future query, report, export, upload and background job.
3. The invitation token is stored as a SHA-256 hash. The raw token is only returned in the registration URL at creation.
4. The QR token is stored as a hash. The PIN is stored as a bcrypt hash plus a keyed lookup hash to make tenant-scoped PIN lookup efficient without storing the PIN in plaintext.
5. The QR payload and PIN are returned once by the approval endpoint in this foundation. A production notification service should deliver them to the visitor securely; do not log or persist raw credentials in browser storage.
6. WhatsApp/SMS/email delivery, approval-link actions, visitor photo storage, refresh-token rotation, subscription enforcement, vehicle-count enforcement, PWA integration and production monitoring are not included yet.
7. Configure HTTPS, secrets management, backups, database least-privilege access, request logging with sensitive-field redaction, rate limits on public visitor endpoints, and security testing before production use.
8. A visitor must be host-approved before check-in. The API checks approval state again at the point of entry.
9. The current frontend is still a demonstration. It must be connected to these endpoints and localStorage demo flows removed before using real visitor records.

## Suggested next milestone

Connect the current React frontend to login, `/api/auth/me`, invitation creation, visitor registration, host decisions, QR/PIN lookup and check-in/check-out. Then add vehicle policy enforcement, WhatsApp notifications, invitation approval links and the remaining admin APIs.

## Windows PowerShell quick test

After starting the server, test health:

```powershell
Invoke-RestMethod http://localhost:5000/api/health
```

Sign in with the bootstrap admin created by `npm run db:seed`:

```powershell
$login = Invoke-RestMethod -Method Post -Uri http://localhost:5000/api/auth/login -ContentType 'application/json' -Body (@{
  email = 'admin@example.com'
  password = 'YOUR_BOOTSTRAP_PASSWORD'
  tenantSlug = 'greenfield-estate'
} | ConvertTo-Json)
$token = $login.accessToken
$headers = @{ Authorization = "Bearer $token" }
Invoke-RestMethod -Uri http://localhost:5000/api/auth/me -Headers $headers
```

Use the actual email/password you placed in `.env`; do not paste passwords into source files.

## Invitation and approval request shapes

Create an invitation (expected arrival must be an ISO 8601 date-time including timezone):

```json
{
  "visitorName": "James Miller",
  "visitorPhone": "+2348035550142",
  "visitorEmail": "james@example.com",
  "purpose": "Personal visit",
  "expectedArrival": "2026-11-20T10:30:00+01:00",
  "destination": "Block A, Apartment 12",
  "vehicle": {
    "plate": "LAG-482-KJ",
    "make": "Toyota",
    "model": "Camry",
    "colour": "Black"
  }
}
```

The API responds with an invitation reference and a registration URL. The raw invitation token is not stored in the database.

Visitor registration:

```json
{
  "invitationToken": "TOKEN_FROM_INVITATION_URL",
  "fullName": "James Miller",
  "phone": "+2348035550142",
  "email": "james@example.com",
  "vehicles": [
    { "plate": "LAG-482-KJ", "make": "Toyota", "model": "Camry", "colour": "Black" }
  ]
}
```

Host decision:

```json
{ "decision": "approved" }
```

Allowed decisions are `approved`, `rejected` and `more_info`. Approval creates an access pass. In this foundation, the QR payload and PIN are returned once in the approval response for controlled development testing.


## Visitor profiles — update 2

Adds organisation-specific reusable profiles. One profile is keyed by (tenant_id, phone); each visit application references it. New profiles start pending and must be verified by a tenant administrator. Public profile lookup requires a valid, unused invitation token AND its matching phone number; phone-only lookup is not allowed.

New endpoints:
- POST `/api/visitor/profile-lookup` — valid invitation token + matching phone.
- GET `/api/visitor-profiles?q=...` — tenant admin, receptionist, security.
- POST `/api/visitor-profiles/:profileId/verify` — tenant admin; body `{ "decision": "verified" }` or `rejected`.
- POST `/api/visitor-profiles/:profileId/photo` — tenant admin/receptionist; multipart field `photo`.
- GET `/api/visitor-profiles/:profileId/photo` — tenant admin/receptionist/security.

Photos are stored privately in `storage/visitor-photos` (not served as public static files), JPG/PNG/WEBP, max 2 MB. Run `npm install` then `npm run db:migrate` after applying this update. Before production, add OTP/contact challenge, encrypted identity-number handling, photo malware/content inspection, retention/consent controls, and secure visitor-side photo retrieval.
