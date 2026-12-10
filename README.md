# DMDAS

Digital Manual Distribution and Accountability System (DMDAS) is a full-stack web application built to help students purchase academic course manuals and help course representatives manage and distribute manuals efficiently. The platform uses secure authentication, department-based access control, and Squad for secure payment processing.

The project is split into three major parts:

- `server/` — Express API + MongoDB backend
- `client/dmdas-app/` — Student-facing Next.js dashboard and portal
- `client/dmdas-website/` — Public marketing/landing website for DMDAS

---

## 1. Project Overview

DMDAS solves a common challenge in academic environments: students often need course manuals, but acquisition and accountability are scattered across manual processes. This system centralizes that process by:

- letting students browse available manuals by department and level
- allowing representatives to upload and manage manuals
- enabling students to pay securely with Squad
- issuing a unique keycode after successful payment
- tracking transaction history, manual collection status, and payout details
- keeping role-based access separate between students and reps

The system is designed around academic roles:

- Student: signs in, buys manuals, views paid manuals, tracks payment and keycode status
- Rep (Course Representative): adds/edit/deletes manuals, manages settlement account info
- Super Rep: oversees department reps, manuals, handovers, and disputes through a dedicated portal

---

## 2. Architecture

### 2.1 Server-side architecture

The backend is an Express application using MongoDB through Mongoose.

Key responsibilities:

- user registration and login
- JWT-based authentication
- role-based authorization (`student`, `rep`)
- manual CRUD APIs for reps
- search and filtering for manuals
- Squad integration for payment initialization, verification, and webhooks
- transaction status tracking
- email and OTP-based PIN reset workflow

### 2.2 Client-side architecture

The frontend is a Next.js app with a student dashboard experience located in `client/dmdas-app`.

Main areas include:

- authentication pages for sign up and sign in
- dashboard overview
- manual purchase flow
- transaction history
- profile/account settings
- rep-related manual management screens and flows

The marketing website in `client/dmdas-website` is a public-facing landing page for the product and may be used for branding, onboarding, and product marketing.

---

## 3. Tech Stack

### Backend

- Node.js
- Express.js
- MongoDB
- Mongoose
- JWT
- Bcrypt
- Squad REST API
- Resend (email)
- Twilio (optional/legacy WhatsApp OTP messaging path)
- Cors and dotenv

### Frontend

- Next.js 16
- React 19
- TypeScript
- Tailwind CSS
- Axios
- Formik + Yup
- Lucide React icons

---

## 4. Repository Structure

```bash
DMDAS/
├── client/
│   ├── dmdas-app/
│   │   ├── app/
│   │   │   ├── (student)/             # Student dashboard routes
│   │   │   ├── (rep)/                 # Course Rep dashboard routes
│   │   │   └── (super-rep)/           # Super Rep portal routes and components
│   │   ├── components/
│   │   ├── public/
│   │   ├── package.json
│   │   ├── README.md
│   │   └── ...
│   └── dmdas-website/
│       ├── src/
│       ├── package.json
│       ├── README.md
│       └── ...
├── server/
│   ├── controllers/
│   ├── middleware/
│   ├── models/
│   │   ├── SuperRepInvite.js
│   │   └── user.model.js
│   ├── routes/
│   │   ├── adminRoutes.js
│   │   ├── repRequestRoutes.js
│   │   ├── superRep.routes.js
│   │   └── superRepRoutes.js
│   ├── util/
│   ├── index.js
│   ├── package.json
│   └── ...
├── README.md
└── .git/
```

---

## 5. Core Modules and Responsibilities

### 5.1 Server models

#### User model (`server/models/user.model.js`)

Represents all users in the system.

Primary fields:

- `fullName`
- `email`
- `matricNumber`
- `department`
- `phoneNumber`
- `level`
- `pin`
- `role` (`student`, `rep`, `super_rep`, legacy `superRep`, `admin`)
- `settlementAccount`
- `pinResetOTP`
- `pinResetExpires`

Important notes:

- `matricNumber` is unique
- `email` is unique
- department + level + role have a unique index for `superRep` entries
- PIN is hashed before storage

Super Rep accounts are created through an admin-issued invitation. The
invitation flow stores a time-limited token in `SuperRepInvite` and creates the
account with the canonical `super_rep` role after onboarding is completed.

#### Manual model (`server/models/manual.model.js`)

Represents an uploaded academic manual.

Primary fields:

- `courseTitle`
- `courseCode`
- `price`
- `semester`
- `printedStock`
- `claimedCount`
- `isAvailable`
- `addedBy` (reference to the rep who uploaded it)

The schema includes:

- a text index on `courseCode`, `courseTitle`, and `semester`
- a virtual property `availableStock`
- a virtual property `stockStatus`

#### Transaction model (`server/models/transaction.model.js`)

Tracks each payment and keycode lifecycle.

Primary fields:

- `transactionRef` (unique Squad reference)
- `studentId` / `matricNumber`
- `manualId` / `courseCode`
- optional `repId`
- `amount` (Naira)
- `status` (`PENDING`, `SUCCESS`, `FAILED`)
- `keycode`
- `gatewayResponse`
- `channel`
- `isRedeemed` and `isPhysicalCollected`
- `dispatchStatus` (`UNCLAIMED`, `CLAIMED`)
- `timestamps`, `paymentDate`, and `collectedAt`

This model is central to the purchase and pickup flow.

#### Notification model (`server/models/notification.model.js`)

Stores authenticated user notifications in MongoDB.

Primary fields:

- `user`
- `title`
- `message`
- `type`
- `read`
- `createdAt`, `updatedAt`

Notifications are created by backend workflows, including welcome messages and
new manual announcements targeted to students whose department and level match
the representative who added the manual.

#### Feedback model (`server/models/feedback.model.js`)

Stores feedback submitted from the help page, including:

- optional user reference, name, email, and role
- category (`suggestion`, `bug_report`, `payment_issue`, `verification_help`, or `other`)
- message (up to 2,000 characters)
- page URL and status (`new`, `reviewed`, or `resolved`)

---

## 6. Backend Routes

All routes are mounted under `/api` in `server/index.js`.

### 6.1 Authentication routes (`server/routes/auth.route.js`)

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/api/signup` | Register a new user |
| POST | `/api/signin` | Log in a user and receive JWT |
| POST | `/api/requestPin` | Request OTP-based PIN reset using matric number + email |
| POST | `/api/requestPinByEmail` | Request PIN reset by email |
| POST | `/api/resetPin` | Reset PIN with OTP |
| GET | `/api/profile` | Get authenticated user profile |
| PUT | `/api/updatePinSetting` | Update authenticated user's PIN |
| PUT | `/api/updateProfileSetting` | Update authenticated user profile info |

### 6.2 Student routes (`server/routes/student.route.js`)

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/api/payments/squad/initiate` | Initialize verified student or representative Squad checkout |
| GET | `/api/payments/squad/verify/:transactionRef` | Verify the authenticated buyer's Squad transaction |
| POST | `/api/transaction/initiate` | Initialize a verified buyer's Interswitch checkout |
| GET | `/api/transaction/verify/:transactionRef` | Verify and fulfill the authenticated buyer's transaction |
| GET | `/api/student/transactionHistory` | Get the authenticated user's transaction history |
| GET | `/api/student/purchasedManuals` | Get the authenticated user's purchased manuals and receipts |
| POST | `/api/student/searchManuals` | Search manuals in the student’s context |
| GET | `/api/student/availableManuals` | Get student-scoped manuals or the representative purchase catalog |
| POST | `/api/webhooks/squad` | Process signed Squad webhook events |

Manual purchase endpoints require identity verification and reject attempts to
purchase a manual listed by the authenticated buyer. Representatives see
available listings from other reps and can retrieve only their own purchase
history and receipts.

### 6.3 Representative routes (`server/routes/rep.route.js`)

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/admin/dashboard` | Welcome route for reps |
| POST | `/api/rep/addManual` | Add a new manual |
| GET | `/api/rep/getManual` | Fetch rep-owned manuals |
| PUT | `/api/rep/editManual/:id` | Update manual details |
| DELETE | `/api/rep/deleteManual/:id` | Delete a manual |
| POST | `/api/rep/resolveAccount` | Resolve bank account details via Squad |
| POST | `/api/rep/saveAccount` | Save settlement details |
| POST | `/api/rep/editBankDetails` | Update saved bank account details |

### 6.4 General routes (`server/routes/general.route.js`)

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/banks` | Fetch supported Nigerian banks for Squad transfers |
| POST | `/api/avatar/upload` | Upload profile avatar (protected) |

### 6.5 Super Rep and administration routes

The Super Rep portal API is mounted at `/api/super-rep` and requires an
authenticated Super Rep or admin account. The separate configuration,
rep-upgrade, and invitation routes are mounted under `/api`; feedback is
mounted at `/api/feedback`.

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/super-rep/overview` | Department oversight dashboard totals |
| GET | `/api/super-rep/reps` | List reps within the Super Rep's department |
| PATCH | `/api/super-rep/reps/:repId/status` | Update a rep's status |
| GET | `/api/super-rep/manuals` | List department manuals for oversight |
| PATCH | `/api/super-rep/manuals/:manualId/moderation` | Moderate a department manual |
| GET | `/api/super-rep/audit` | Retrieve handover audit data |
| GET | `/api/super-rep/disputes` | List department disputes |
| PATCH | `/api/super-rep/disputes/:id` | Resolve a department dispute |
| GET, PATCH | `/api/config/matric-years` | Read or update matric-year configuration |
| GET | `/api/super-rep/rep-requests` | List course-rep upgrade requests |
| PATCH | `/api/super-rep/rep-requests/:userId` | Review a course-rep upgrade request |
| POST | `/api/admin/invite-super-rep` | Admin sends a Super Rep onboarding invitation |
| GET | `/api/auth/super-rep-invite/:token` | Validate a Super Rep invitation |
| POST | `/api/auth/super-rep-invite/complete` | Complete invited Super Rep account setup |

Super Rep dashboard pages live under
`client/dmdas-app/app/(super-rep)/super-rep/` and are served at
`/super-rep/dashboard`, `/super-rep/reps`, `/super-rep/manuals`,
`/super-rep/audit`, `/super-rep/disputes`, `/super-rep/buy-manuals`, and
`/super-rep/my-receipts`. The invitation API generates a
`/super-rep-invite?token=...` frontend link; an invitation page for that path is
not currently present in `client/dmdas-app/app/`.

### 6.6 Feedback routes (`server/routes/feedback.routes.js`)

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/api/feedback` | Save feedback; authentication is optional |
| GET | `/api/feedback` | List feedback for authenticated admins and Super Reps |

Feedback submissions require a message between 5 and 2,000 characters. If a
valid bearer token is supplied, the submission is associated with that user;
otherwise it is stored as visitor feedback. The backend saves submissions to
MongoDB and sends an email notification through Resend when `RESEND_API_KEY` is
configured. A temporary email delivery failure does not discard the saved
feedback.

---

## 7. Authentication and Authorization

Authentication is handled in `server/middleware/auth.js`.

### JWT verification

Every protected route uses a Bearer token:

```http
Authorization: Bearer <token>
```

The middleware:

- checks for the token
- verifies the JWT against `jwtSecretKey`
- loads the corresponding user from MongoDB
- attaches it to `req.user`
- rejects expired, invalid, or missing authorization tokens

### Role protection

- `isRep` allows only accounts with `role === 'rep'`
- `isStudent` allows only accounts with `role === 'student'`

This prevents unauthorized access to manual management and student-only features.

---

## 8. User Flows

### 8.1 Student sign up

A student creates an account with:

- full name
- email
- matric number
- department
- phone number
- level
- pin
- role

The system:

- validates required fields
- hashes the PIN using bcrypt
- creates a MongoDB user record
- sends a Welcome email
- returns a JWT for immediate access

### 8.2 Student sign in

The student signs in using:

- matric number
- PIN

The API compares the supplied PIN with the hashed value in the database and returns user info plus a JWT.

### 8.3 Password/PIN reset

There are two reset paths:

1. Request by matric number + email
2. Request by email only

Then the user receives:

- a 6-digit OTP via email (preferred flow)
- or via WhatsApp in the older/alternative flow

The OTP is stored with expiry time in the user document and validated before the new PIN is saved.

### 8.4 Rep manual management

A representative can:

- add a course manual with `courseCode`, `courseTitle`, `price`, `semester`, `printedStock`
- edit existing manual data
- delete their own uploaded manuals
- fetch all manuals uploaded by their own account

They are restricted to the content they created.

### 8.5 Student manual purchase

The transaction lifecycle works like this:

1. Student selects a manual and clicks purchase
2. API calls Squad to initialize a transaction
3. Backend stores a pending transaction record with:
   - unique Squad transaction reference
   - manual, student, rep, and expected amount
   - no keycode until a successful payment is confirmed
4. Student is redirected to Squad's `checkout_url`
5. Squad sends a signed webhook to the backend after successful charge
6. Backend verifies the amount and atomically updates the transaction to `SUCCESS`, issuing a keycode only once
7. Student receives the keycode and can claim their manual from the rep

### 8.6 Notifications

Notifications are persisted by the backend and retrieved for the authenticated
user through:

```http
GET /api/notifications
GET /api/notifications/unread-count
PATCH /api/notifications/read
```

The student dashboard displays notifications in the navbar bell menu and in the
Profile settings Notifications tab. The rep portal displays persisted payment
and manual-collection activity in its notification menu, with a numeric unread
count and a mark-all-as-read action. Both portals check only the unread count
every 60 seconds while visible, pause polling in hidden tabs, and refresh
immediately when the page becomes visible or focused. The full notification list
is loaded when the unread count increases or the user opens the notification
menu. The student navbar links to
the Profile settings Notifications tab.

The notification popup is responsive across device sizes:

- on mobile, it uses viewport-safe horizontal margins and full available width
- on larger screens, it remains a right-aligned dropdown below the notification bell
- notification content wraps long titles and messages without causing horizontal overflow

The PWA install action is available from both student and course-rep dashboard
sidebars. It captures the browser's native `beforeinstallprompt` event and
invokes it from the user's install-button click. The browser controls the final
confirmation; the website cannot silently install the app or force a prompt to
appear. On Android, the native prompt is available only after a supported
browser determines that the deployed site is installable. If Chrome has not
offered the prompt, the install action explains that it is not currently
available instead of pretending to download an app. iOS does not expose this
native prompt API, so users add the web app to their Home Screen from Safari.

The installable app is the DMDAS website packaged by the browser as a
standalone web app, not a native Android APK. Its manifest is
`client/dmdas-app/public/manifest.json`; Serwist builds the root-scoped service
worker from `client/dmdas-app/app/sw.ts` to `client/dmdas-app/public/sw.js`,
which the app registers at `/`.

### 8.7 PWA installation

The student and Course Rep dashboards share the same PWA install action. For
Android, use a current version of Chrome (or Samsung Internet on a Samsung
device) and open the deployed site directly in the browser, not inside an
in-app browser. PWA installation requires a secure HTTPS origin and a valid,
same-origin web app manifest and service worker. The manifest declares a
standalone display mode and 192x192 and 512x512 PNG icons.

The browser decides when to provide the native install prompt. If it is not
available on a device, check the deployed—not just local—assets:

- `https://<frontend-host>/manifest.json` should return HTTP 200 with valid
  manifest JSON.
- `https://<frontend-host>/sw.js` should return HTTP 200 and JavaScript, and
  the browser should show the root-scoped service worker as active.
- The manifest's icon and screenshot URLs should return HTTP 200 with the
  correct image content.
- Open the HTTPS site directly in Android Chrome, allow the page to finish
  loading, then retry the install button. A browser may withhold installation
  if the app is already installed or its installability checks have not passed.

The web install prompt requires a user gesture and explicit browser consent;
it does not download an APK. Browsers that do not expose a native prompt cannot
be forced to show one by application code. On iPhone and iPad, use Safari's
Share menu and choose **Add to Home Screen**.

### 8.8 Feedback

The help page lets visitors and signed-in users submit feedback. Submitters can
choose a category, add a message, and optionally include their name and email.
Signed-in users are identified from their bearer token. Feedback is saved in
MongoDB and, when Resend is configured, an email notification is sent to the
configured feedback receiver.

### 8.9 Representative purchases

The rep portal includes separate **Buy Manuals** and **My Receipts** pages.
Representatives can search and filter other reps' available listings, complete
verified Squad checkout, and view their own payment status, collection status,
QR codes, and keycodes without mixing purchases with manuals they sell.

---

## 9. Payment Integration

This project integrates with Squad's REST APIs for secure payments and representative transfers.

### Initialization flow

The initialization endpoint uses:

```js
POST /api/transaction/initiate
```

It performs:

- validation of the selected `manualId` and stored manual price
- lookup of the selected manual
- call to Squad's `/transaction/initiate` endpoint using an integer kobo amount
- creation of a pending Mongoose transaction record before returning `checkout_url`

### Webhook handling

The webhook route is:

```js
POST /api/webhooks/squad
```

The handler validates the `x-squad-encrypted-body` HMAC-SHA512 signature. On `charge_successful`, it checks the expected amount and uses an atomic Mongoose update to set `SUCCESS`, assign a single-use keycode, and trigger the Email Clearance Pass. Duplicate webhooks and concurrent verification requests cannot fulfill the same transaction twice.

### Transaction verification

```js
GET /api/transaction/verify/:transactionRef
```

This endpoint confirms payment status with Squad and returns summary data including:

- Squad transaction reference
- amount paid
- keycode
- course code and title
- rep name
- pickup status

### Squad Sandbox checklist

1. Use sandbox API keys and set `SQUAD_BASE_URL=https://sandbox-api-d.squadco.com`.
2. Configure Squad's webhook URL as `https://<backend-host>/api/webhooks/squad` and use the matching secret key.
3. Set `SQUAD_CALLBACK_URL` to the frontend `/purchase-manual/checkout-success` page.
4. Purchase a manual; confirm the pending MongoDB `Transaction` has the expected Naira amount and a unique `transactionRef`.
5. Complete a sandbox checkout, then verify the transaction and confirm it is `SUCCESS` with one keycode and one Email Clearance Pass dispatch.
6. Replay the same signed webhook and verify no second keycode is generated and the manual's `claimedCount` changes only after rep collection confirmation.
7. For virtual-account transfer testing, call Squad sandbox `POST /virtual-account/simulate/payment` with the test account and amount from the sandbox account flow, then verify the signed webhook and transaction status.

---

## 10. Manual Search and Filtering

The search logic in `server/controllers/manual.controller.js` allows students to discover manuals from their department and level.

It does the following:

- excludes manuals already purchased by that student
- finds reps in the same department and level
- searches by course code or title
- optionally filters by semester
- falls back to broader results if department-specific results are empty

This gives students a useful experience while maintaining academic context boundaries.

---

## 11. Important API Behavior and Notes

### 11.1 App initialization

In `server/index.js`, the backend:

- configures express JSON parsing and URL encoding
- enables CORS
- establishes MongoDB connection using `MONGO_URI`
- starts the Express server on `PORT` or `5000`
- mounts all route groups under `/api`
- adds a 404 handler

### 11.2 Error handling

The API includes:

- JSON parse error handling for malformed payloads
- route not found handling
- permission-related errors for unauthorized users
- authentication failures with clear messages

### 11.3 Data validation

The app validates:

- required fields for sign up, sign in, manual creation, and transfers
- amount positivity for transactions
- valid object IDs for manual references
- duplicate course codes
- correct bank account data before saving

---

## 12. Frontend Flow Overview

### Student portal (`client/dmdas-app`)

The student portal is built using modular Next.js App Router pages.

Important pages include:

- `app/signin/page.tsx` — student login
- `app/signup/page.tsx` — registration page
- `app/(student)/dashboard/page.tsx` — dashboard overview
- `app/(student)/purchase-manual/page.tsx` — manual selection and purchase page
- `app/(student)/transaction-history/page.tsx` — transaction history
- `app/(student)/available-manuals/page.tsx` — manual list and discovery page
- `app/(student)/my-profile-settings/page.tsx` — account settings

Students access protected areas through a session token stored in `sessionStorage` and validated by the backend.

The dashboard navbar includes:

- authenticated backend notifications
- unread notification count
- responsive notification popup for mobile and desktop
- empty-state messaging when no notifications exist
- navigation to all notifications in Profile settings

### Marketing website (`client/dmdas-website`)

This site is used to market DMDAS publicly and may be deployed independently for branding and product positioning. It includes pages like:

- home
- about
- features
- how it works
- FAQ
- contact

### Representative portal (`client/dmdas-app/app/(rep)`)

The Course Rep dashboard includes manual management, **Buy Manuals**, and
**My Receipts** sections alongside student, settlement, history, and reporting
tools.

---

## 13. Environment Variables

The backend reads values from environment variables. A typical setup should include:

```env
PORT=5000
MONGO_URI=mongodb+srv://<username>:<password>@<cluster>/<database>
jwtSecretKey=your_jwt_secret_key
SQUAD_SECRET_KEY=your_squad_secret_key
SQUAD_PUBLIC_KEY=your_squad_public_key
SQUAD_BASE_URL=https://sandbox-api-d.squadco.com
SQUAD_WEBHOOK_URL=https://your-api-domain/api/webhooks/squad
SQUAD_CALLBACK_URL=https://your-frontend-domain/purchase-manual/checkout-success
RESEND_API_KEY=your_resend_key
RESEND_FROM_EMAIL=your_verified_resend_sender
FEEDBACK_RECEIVER_EMAIL=your_support_inbox
TWILIO_ACCOUNT_SID=your_twilio_account_sid
TWILIO_AUTH_TOKEN=your_twilio_auth_token
```

Note:

- `jwtSecretKey` is required for token issuance and validation
- `SQUAD_SECRET_KEY` is required for Squad API calls and webhook verification
- `RESEND_API_KEY` enables email notifications, including feedback forwarding
- `RESEND_FROM_EMAIL` and `FEEDBACK_RECEIVER_EMAIL` optionally configure the
  sender and recipient for feedback notification emails

The frontend may also rely on environment variables for API base URL configuration, especially if deployed in different environments.

---

## 14. Local Development Setup

### 14.1 Install backend dependencies

```bash
cd server
npm install
```

### 14.2 Install frontend dependencies

```bash
cd client/dmdas-app
npm install
```

And/or the marketing site:

```bash
cd client/dmdas-website
npm install
```

### 14.3 Run backend

```bash
cd server
npm start
```

### 14.4 Run student portal

```bash
cd client/dmdas-app
npm run dev
```

### 14.5 Run marketing website

```bash
cd client/dmdas-website
npm run dev
```

---

## 15. Production and Deployment Notes

This project is designed for deployment in a full-stack environment, with:

- backend hosted as an Express service
- frontend deployed as a Next.js app
- MongoDB hosted remotely
- Squad configured with production keys and `SQUAD_BASE_URL=https://api-d.squadco.com`
- email provider configured in production

Important deployment considerations:

- ensure the backend’s `MONGO_URI` points to the production database
- configure proper CORS rules for client domains
- set app URL callbacks to production payment pages
- verify webhook URL and signature handling on deployment
- use secure environment variables instead of hardcoded secrets

---

## 16. Business Logic Summary

DMDAS essentially follows this lifecycle:

1. A rep uploads course manuals
2. Students browse manuals by department/level
3. Student selects a manual and pays through Squad
4. System records transaction and keycode
5. Student receives a claim keycode
6. Rep confirms manual collection and updates status
7. Transaction and payment history remain visible to the student
8. The system supports accountability and auditability of manual sales

---

## 17. Security Considerations

The project already includes important protections, but production hardening should still include:

- securing all environment variables
- validating all incoming request bodies
- limiting route access with middleware
- protecting webhook endpoints from spoofed requests
- avoiding logging sensitive payment or personal data unnecessarily
- using HTTPS for all production routes
- applying rate limiting and request validation in production if needed

---

## 18. Potential Improvements

A production-ready version of this project could benefit from:

- Admin dashboard for managing users and reps
- manual claim confirmation flow for reps
- automated payout processing to reps
- better analytics and sales reporting
- stronger role-based dashboards
- email/phone verification at signup
- transaction refund handling
- QR-code based manual pickup verification
- unit and integration testing coverage

---

## 19. Summary

DMDAS is a practical academic marketplace and accountability system that combines:

- student purchasing workflows
- rep manual management
- secure payment processing with Squad
- role-based access control
- database-backed tracking of manual distribution and collection

It is built using modern JavaScript technologies and is structured to support both student usability and institutional accountability.

---

## 20. Quick Start Checklist

```bash
# 1. Install backend dependencies
cd server && npm install

# 2. Install student app dependencies
cd ../client/dmdas-app && npm install

# 3. Install marketing app dependencies
cd ../dmdas-website && npm install

# 4. Configure environment variables
# Add .env values as described above

# 5. Start backend
cd ../../server && npm start

# 6. Start student app
cd ../client/dmdas-app && npm run dev

# 7. Start marketing site
cd ../dmdas-website && npm run dev
```

For any future extension or enhancement, the backend logic and data models are the right place to begin, followed by the relevant Next.js page updates for the user-facing experience.
