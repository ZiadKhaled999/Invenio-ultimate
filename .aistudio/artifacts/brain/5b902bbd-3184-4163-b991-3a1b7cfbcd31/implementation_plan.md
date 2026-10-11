# Authentication & Verification Flow Fix

Address the "Additional verification is required" error during sign-in, guarantee that sign-in operates strictly via email address and password without extraneous OTP hurdles, and ensure the sign-up OTP verification process succeeds seamlessly under Clerk's development mode constraints.

## User Review & Critical Decisions

> [!IMPORTANT]
> Key decisions confirmed during Phase 1 clarification:
> - **Sign-In Flow**: Strictly email and password only. No secondary OTP or additional verification requirements for regular sign-in.
> - **Sign-Up Flow**: Retains 6-digit email OTP verification.
> - **Clerk Development Mode**: The project uses a Clerk Development Instance (`pk_test_...`). In Clerk development instances, live email delivery can be suppressed, throttled (100 emails/month ceiling), or require the standardized Clerk development verification code (`424242`).

- **Confirmed Decision 1**: Keep sign-in simple, fast, and fail-closed: validate credentials directly via `signIn.create({ identifier, password })`. If Clerk reports `needs_first_factor` because a previous sign-up attempt left the email address unverified, provide an immediate, clear path to finish email verification or reset, without mysterious error alerts.
- **Confirmed Decision 2**: In the sign-up verification screen, explicitly assist developers and testers using Clerk test instances by showing support for Clerk's standard test code (`424242`) alongside real email delivery, preventing blocked onboarding loops.

---

## 1. Overview & Core Concept

- **What It Does**: Resolves authentication bottlenecks in Invenio so existing members can log in immediately using their email and password, while new users can sign up and verify their email with transparent feedback and reliable OTP validation.
- **Root Causes Identified**:
  1. **Unverified Account State in Clerk**: When a user registers but the email OTP step is not completed, Clerk marks the user as incomplete/unverified. When that user subsequently attempts to sign in, Clerk rejects completion and enters `needs_first_factor`. The previous fallback logic output a confusing alert ("Additional verification is required..."), leaving the user stranded.
  2. **Clerk Development Email Delivery**: In development mode (`pk_test_...`), Clerk limits live emails and designates `424242` as the universal development OTP code. Without displaying this helper, users testing with personal emails wait indefinitely for emails that Clerk's development environment may not dispatch.
  3. **Strict Credential Sign-In Enforcement**: The sign-in interface must be dedicated strictly to email + password credentials without diverting users to multi-factor steps unless specifically configured.

---

## 2. User Experience & Visual Design

### Sign-In Experience (Email & Password Only)
- **Minimalist Form**: Clean email and password inputs with password toggle.
- **Immediate Feedback**: Successful login instantly activates the Clerk session and opens Invenio without delays or unexpected modals.
- **Clear Error Messaging**: If the password is wrong, an inline minimalist red notice appears: *"Incorrect password. Please double-check your password and try again."*
- **Actionable Recovery for Incomplete Accounts**: If an account exists but was never verified during sign-up, the error message specifically informs the user: *"This account has not finished email verification yet. Tap below to complete verification or sign up."*

### Sign-Up Experience (Reliable OTP Verification)
- **Step 1 (Account Creation)**: Collects first name, last name, email, and password. Renders the required `id="clerk-captcha"` widget container so Turnstile bot protection never silently drops verification tokens.
- **Step 1.5 (Email OTP Verification)**:
  - 6-digit auto-advancing `OtpBoxes` interface with paste support.
  - Development hint: A subtle helper banner noting *"Testing in development mode? Use Clerk test code 424242 if your email is delayed."*
  - Resend button with feedback (*"A fresh code has been sent."*).
- **Post-Verification**: Immediately transitions to profile setup and personalized taste picker.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: Streamline Sign-In to Email + Password Only**
  - *Chosen Approach*: `signIn.create({ identifier, password })` directly activates the session if status is `complete`. If `needs_first_factor` is triggered due to an unverified email, provide a direct one-click button to enter the verification code or re-send verification, rather than an ambiguous error string.
  - *Why*: Meets the user's explicit requirement that sign-in must only require email and password.
- **Decision 2: Clerk Development Mode OTP Helper**
  - *Chosen Approach*: Support both live Clerk emails and Clerk's standard development code `424242` during test mode (`import.meta.env.DEV` or `pk_test_` key).
  - *Why*: Eliminates the "OTP never arrives" roadblock caused by Clerk development instance mailer limits.
- **Decision 3: Maintain Fail-Closed Security Discipline**
  - *Chosen Approach*: Retain the requirement that only verified Clerk sessions grant access (no bypasses or fake local credentials, preserving user security).
  - *Why*: Upholds the project's core architecture and security standards as defined in `AGENTS.md`.

---

## 4. Technical Architecture & Data Strategy

```
┌────────────────────────────────────────────────────────┐
│                      Client UI                         │
│                                                        │
│   ┌─────────────────────┐    ┌─────────────────────┐   │
│   │     SignInView      │    │    SignupFlowView   │   │
│   │  (Email + Password) │    │   (Account + OTP)   │   │
│   └──────────┬──────────┘    └──────────┬──────────┘   │
└──────────────┼──────────────────────────┼──────────────┘
               │                          │
               ▼                          ▼
┌────────────────────────────────────────────────────────┐
│                   Clerk React SDK                      │
│                                                        │
│  signIn.create({ identifier, password })               │
│    ├─ status: 'complete' ──────────► setActive()       │
│    └─ status: 'needs_first_factor' ─► Unverified Help  │
│                                                        │
│  signUp.create() & prepareEmailAddressVerification()   │
│    ├─ clerk-captcha container validated                │
│    └─ OtpBoxes (supports live code & 424242 test code) │
└────────────────────────────────────────────────────────┘
```

### Component & State Adjustments
1. **`SignInView` in `src/app/components/AuthScreen.tsx`**:
   - Revert back to strict email + password authentication.
   - Remove unnecessary multi-factor prompts.
   - Detect unverified account responses and provide a clean direct bridge to verify the email.
2. **`SignupFlowView` in `src/app/components/AuthScreen.tsx`**:
   - Verify `clerk-captcha` container is rendered before `signUp.create()`.
   - Ensure `prepareEmailAddressVerification({ strategy: 'email_code' })` triggers properly.
   - Add development hint for test code `424242` so the user is never blocked while testing.
