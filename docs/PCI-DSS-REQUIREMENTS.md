# PCI-DSS v4.0 Requirements Guide

> A practical reference for QA engineers and automation testers.  
> This document explains what each PCI-DSS requirement means, **why it exists**, and **how we test it** in this framework.

---

## What is PCI-DSS?

**Payment Card Industry Data Security Standard (PCI-DSS)** is a set of security requirements established by the PCI Security Standards Council (Visa, Mastercard, Amex, Discover, JCB) to protect cardholder data.

Any organisation that **stores, processes, or transmits** payment card data must comply. Non-compliance can result in fines, card scheme bans, and reputational damage.

The current version is **PCI-DSS v4.0** (released March 2022, mandatory from March 2025).

---

## The 12 Requirements — Full Reference

### ✅ Req 1 — Install and Maintain Network Security Controls
**What:** Firewalls, network segmentation, rules that restrict traffic between payment systems and untrusted networks.  
**Why:** Prevents attackers from reaching card data systems through unprotected network paths.  
**Testable via automation?** ❌ No — requires network scanning tools (Nessus, OpenVAS). Out of scope for app-level frameworks.

---

### ✅ Req 2 — Apply Secure Configurations to All System Components
**What:** No vendor-default passwords. Remove unnecessary services. Harden all system components.  
**Why:** Default credentials and exposed services are the first thing attackers exploit.  
**Testable via automation?** ⚠️ Partially — we test:
- Default credentials rejected at login (Req 2.1)
- Server version not leaked in response headers (Req 2.2)
- Unnecessary HTTP verbs rejected (TRACE, OPTIONS)

---

### ✅ Req 3 — Protect Stored Account Data
**What:** PAN (card number) must be masked or encrypted at rest. CVV must **never** be stored after authorisation. PAN must not appear in logs.  
**Why:** If a database is breached, unmasked PANs are immediately usable for fraud.  
**Key rules:**
- Display max: first 6 + last 4 digits only (`411111******1111`)
- CVV: never stored, never returned in API responses
- Encrypt PANs at rest with AES-256

**Testable via automation?** ✅ Fully — our `card-data.test.ts` covers all scenarios.

---

### ✅ Req 4 — Protect Cardholder Data with Strong Cryptography During Transmission
**What:** All PAN transmission must use TLS 1.2 or higher. No card data over HTTP. HSTS enforced.  
**Why:** Man-in-the-middle attacks can intercept unencrypted payment data in transit.  
**Testable via automation?** ✅ Yes — we test:
- HSTS header present with sufficient max-age
- Token not passed as URL query parameter (appears in server logs)
- No card data in plain-text requests
- SSL Labs / testssl.sh recommended for full TLS version/cipher testing

---

### ✅ Req 5 — Protect All Systems and Networks from Malicious Software
**What:** Anti-malware on all systems that could be affected by malware. Regular scans.  
**Why:** Malware (keyloggers, skimmers) can capture card data before encryption.  
**Testable via automation?** ❌ No — endpoint/OS security domain. Requires endpoint protection tools. Out of scope.

---

### ✅ Req 6 — Develop and Maintain Secure Systems and Software
**What:** Patch management, secure SDLC, code review, OWASP Top 10 protections. No injection vulnerabilities. Security headers required.  
**Why:** Unpatched and insecure applications are the most common attack vector.  
**OWASP coverage required:**
- A01: Broken Access Control
- A02: Cryptographic Failures
- A03: Injection (SQL, XSS, NoSQL)
- A05: Security Misconfiguration
- A07: Identification/Authentication Failures

**Testable via automation?** ✅ Fully — our `injection.test.ts` and `headers.test.ts` cover this.

---

### ✅ Req 7 — Restrict Access to System Components and Cardholder Data by Business Need
**What:** Least-privilege access. Role-based access control. No unnecessary access to card systems.  
**Why:** Limiting who can access what reduces blast radius of both external attacks and insider threats.  
**Testable via automation?** ✅ Fully — our `access-control.test.ts` covers:
- Unauthenticated access blocked
- Role-based permission enforcement
- Horizontal privilege escalation prevention

---

### ✅ Req 8 — Identify Users and Authenticate Access to System Components
**What:** Unique IDs for all users. Strong passwords. MFA. Account lockout. Token expiry. No shared credentials.  
**Why:** Shared or weak credentials make it impossible to attribute actions to specific individuals.  
**Key controls:**
- Lockout after ≤ 6 failed attempts (Req 8.3.4)
- Passwords ≥ 12 characters
- Session idle timeout ≤ 15 minutes
- Tokens must expire

**Testable via automation?** ✅ Fully — our `auth.test.ts` and UI `session.test.ts` cover this.

---

### ✅ Req 9 — Restrict Physical Access to Cardholder Data
**What:** Physical security of data centres, POS terminals, server rooms, paper records.  
**Why:** Physical access to hardware bypasses all software security.  
**Testable via automation?** ❌ No — physical security domain. Out of scope.

---

### ✅ Req 10 — Log and Monitor All Access to System Components and Cardholder Data
**What:** Audit logs for all sensitive actions. Logs must include: who, what, when, where, outcome. Logs must be tamper-evident and retained ≥ 12 months.  
**Why:** Without logs, you can't detect breaches, investigate incidents, or prove compliance.  
**Required log events:**
- All logins (success + failure)
- All cardholder data access
- All admin actions
- All auth failures and permission denials

**Testable via automation?** ✅ Fully — our `audit-log.test.ts` verifies all log events and immutability.

---

### ✅ Req 11 — Test Security of Systems and Networks Regularly
**What:** Vulnerability scanning (quarterly), penetration testing (annual), intrusion detection.  
**Why:** New vulnerabilities emerge constantly — periodic testing catches what wasn't a problem before.  
**Testable via automation?** ⚠️ Partially — our framework covers the automated layer:
- Security header checks
- Injection probes
- Auth control verification

Full coverage requires: OWASP ZAP, Burp Suite, testssl.sh, and scheduled pen tests.

---

### ✅ Req 12 — Support Information Security with Organizational Policies
**What:** Written security policies. Risk assessments. Vendor management. Incident response plans. Security awareness training.  
**Why:** Technical controls alone aren't enough — people and processes must support them.  
**Testable via automation?** ❌ No — organisational/policy domain. Out of scope for code.

---

## Summary Table

| Req | Name | In Framework? | Test Files |
|-----|------|--------------|------------|
| 1 | Network Controls | ❌ Out of scope | — |
| 2 | Secure Configurations | ✅ Partial | `headers.test.ts`, `auth.test.ts` |
| 3 | Stored Data Protection | ✅ Full | `card-data.test.ts`, `card-form.test.ts` |
| 4 | Transmission Security | ✅ Full | `tls.test.ts` |
| 5 | Malware Protection | ❌ Out of scope | — |
| 6 | Secure Development | ✅ Full | `injection.test.ts`, `headers.test.ts` |
| 7 | Access Restriction | ✅ Full | `access-control.test.ts` |
| 8 | Authentication | ✅ Full | `auth.test.ts`, `session.test.ts` |
| 9 | Physical Access | ❌ Out of scope | — |
| 10 | Logging & Monitoring | ✅ Full | `audit-log.test.ts` |
| 11 | Regular Testing | ✅ Partial | All security tests |
| 12 | Policies | ❌ Out of scope | — |

---

## Glossary

| Term | Definition |
|------|-----------|
| **PAN** | Primary Account Number — the 16-digit card number |
| **CHD** | Cardholder Data — PAN + name + expiry |
| **SAD** | Sensitive Authentication Data — CVV, PIN, full mag stripe. Must never be stored post-auth |
| **CDE** | Cardholder Data Environment — systems that store/process/transmit CHD |
| **SAQ** | Self-Assessment Questionnaire — compliance self-reporting tool |
| **QSA** | Qualified Security Assessor — certified auditor who performs formal PCI assessments |
| **HSTS** | HTTP Strict Transport Security — browser header enforcing HTTPS |
| **RBAC** | Role-Based Access Control — permissions assigned to roles, not individuals |
