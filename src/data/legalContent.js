// Content for the /privacy-policy, /terms, and /refund-policy pages
// (see src/components/legal/LegalPage.jsx for the renderer).
const LEGAL_ENTITY = {
  name: "Smart Score",
  registeredAddress: "Bengaluru, Karnataka, India",
  gstin: "Not applicable",
  supportEmail: "ashwinidn1994@gmail.com",
  jurisdiction: "the courts of Bengaluru, Karnataka, India",
};

const LEGAL_LAST_UPDATED = "1 January 2027";

export const PRIVACY_POLICY = {
  title: "Privacy Policy",
  lastUpdated: LEGAL_LAST_UPDATED,
  intro:
    "This policy explains what information Smart Score collects, why, and how it's used and protected. By creating an account, you agree to the practices described here.",
  sections: [
    {
      heading: "1. Who we are",
      paragraphs: [
        `Smart Score (${LEGAL_ENTITY.name}) operates an exam-preparation platform for engineering students — past-paper question analytics, AI syllabus search, and AI-generated model papers. This policy covers the Smart Score web app and its supporting backend services.`,
      ],
    },
    {
      heading: "2. Information we collect",
      paragraphs: ["We collect only what's needed to run the app and personalize your results:"],
      list: [
        "Account & profile — name, phone number, college, university, program, branch, and semester, collected when you complete your profile.",
        "Sign-in data — your email address from Google Sign-In, used for identifying your account and sending invoices; we don't request or store your Google profile photo.",
        "Payment data — order amounts, currency, and Razorpay's order/payment reference IDs. We never see or store your card, UPI, or bank details — Razorpay's own checkout handles that directly.",
        "Usage data — the subjects you view, questions you star/bookmark, filters you apply, and syllabus text you paste into Predicted Questions (used to match questions and generate your AI report).",
        "Device & security data — a non-identifying device fingerprint (derived from browser/device signals, not your IP address) and session activity, used to enforce the registered-device login limit and detect unusual login activity.",
      ],
    },
    {
      heading: "3. How we use your information",
      list: [
        "To show you the right subjects, papers, and pricing for your university, branch, and semester.",
        "To process subject unlocks and search-credit purchases, and to generate invoices.",
        "To run your Predicted Questions searches through our AI provider and return matched questions plus a study report.",
        "To enforce login-security limits (a configurable maximum of registered devices, one active session) and flag unusual activity for review.",
        "To respond to support requests, payment queries, and refund requests you submit in-app.",
      ],
    },
    {
      heading: "4. Third-party services we use",
      paragraphs: [
        "We rely on a small number of trusted providers to run Smart Score. Each only receives the data it needs to do its job:",
      ],
      list: [
        "Supabase — hosts our database, authentication, file storage, and backend functions.",
        "Google — provides Google Sign-In for authentication.",
        "Razorpay — processes all payments for subject unlocks and search-credit purchases. Razorpay is PCI-DSS compliant; Smart Score never touches your raw card or bank credentials.",
        "Google Gemini (Google AI) — processes uploaded past-paper PDFs to extract questions, and processes the syllabus text you paste into Predicted Questions to generate matched questions and your AI study report.",
        "Google AdSense — displays advertisements on public student-facing study pages to help keep Smart Score accessible. Google and its partners may use cookies or local storage to serve ads based on your prior visits to Smart Score or other websites. You can opt out of personalised advertising anytime via Google Ad Settings (adssettings.google.com) or aboutads.info.",
      ],
    },
    {
      heading: "5. Google advertising and cookies",
      paragraphs: [
        "Smart Score uses Google AdSense on selected public student-facing study pages in India (never on sign-in, account, legal, error, or administrator pages). Google may use advertising cookies, local storage, and similar technologies to measure ad performance, limit repeated ads, and show personalised or non-personalised advertising.",
        "When you visit, Smart Score displays a privacy-choice notice where you can allow advertising or switch to necessary cookies only. Choosing necessary cookies only disables Google AdSense scripts and ad units on this device while keeping all public study content available. Your choice is saved on this device and can be updated anytime using the Privacy choices link in the page footer.",
      ],
    },
    {
      heading: "6. Your advertising choices",
      paragraphs: [
        "You can change your Smart Score preference at any time using the Privacy choices link in the page footer. You can also manage Google personalised advertising at adssettings.google.com. If you clear browser storage or cookies, your preference may need to be selected again.",
      ],
    },
    {
      heading: "7. Data retention",
      list: [
        "Profile, subscription, and payment records are kept for as long as your account is active, and afterwards as needed to meet accounting and tax record-keeping obligations.",
        "Saved Predicted Questions Reports are automatically hidden 30 days after you generate them.",
        "Device and security-activity records are kept to support the login-security features described above.",
      ],
    },
    {
      heading: "8. Your rights",
      list: [
        `You can review and correct your profile details anytime from the app.`,
        `To request a copy of your data, or to request deletion of your account and associated data, email us at ${LEGAL_ENTITY.supportEmail} — we don't yet have a self-service delete button in the app, so this is handled manually by our support team.`,
      ],
    },
    {
      heading: "9. Security",
      paragraphs: [
        "We limit each account to a configurable number of registered devices with only one active session at a time, automatically sign you out after 8 hours of inactivity, and flag unusual login patterns for admin review. No system is perfectly secure, but we take reasonable, industry-standard measures to protect your data.",
      ],
    },
    {
      heading: "10. Children's privacy",
      paragraphs: [
        "Smart Score is intended for engineering students and is not directed at children under 13. We don't knowingly collect personal information from children under 13.",
      ],
    },
    {
      heading: "11. Changes to this policy",
      paragraphs: [
        `We may update this policy as the product changes. Material changes will be reflected by updating the "last updated" date above; continued use of Smart Score after a change means you accept the revised policy.`,
      ],
    },
    {
      heading: "12. Contact us",
      paragraphs: [`Questions about this policy? Email us at ${LEGAL_ENTITY.supportEmail}.`],
    },
  ],
};

export const TERMS_OF_SERVICE = {
  title: "Terms of Service",
  lastUpdated: LEGAL_LAST_UPDATED,
  intro:
    "These terms govern your use of Smart Score. By creating an account or using the app, you agree to them. If you don't agree, please don't use Smart Score.",
  sections: [
    {
      heading: "1. The service",
      paragraphs: [
        "Smart Score analyses past exam papers to rank questions and topics by how often they repeat, lets you search your syllabus against that question bank for an AI-generated study report, and generates AI model papers. It's a study aid, not a guarantee of what will appear on your actual exam.",
      ],
    },
    {
      heading: "2. Your account",
      list: [
        "You sign in with Google and complete a profile (university, program, branch, semester, phone number) — this determines which subjects and papers you see, so keep it accurate.",
        "One account is for one person. You're responsible for keeping your account secure and for all activity under it.",
        "We limit accounts to a configurable number of registered devices with one active session at a time; signing in once the cap is reached will block the new device until an existing one is removed or support resets your slots, and unusual activity may be flagged for review.",
      ],
    },
    {
      heading: "3. Subscriptions and search credits",
      list: [
        "Subject access is unlocked individually, per subject, for a fixed validity period shown at checkout (typically a few months) — not an auto-renewing subscription. Access simply ends when the validity period expires; you can unlock again anytime.",
        "Predicted Questions searches use search credits — you start with a small number free, receive more when you unlock a subject, and can buy additional packs. Credits don't expire, but they're not refundable once purchased except as described in our Refund Policy.",
        "Prices are shown in INR inclusive of applicable taxes. We may change prices for future purchases; this never affects access you've already paid for.",
        "A limited free preview (a capped number of questions/topics/keywords) is available on paid subjects so you can evaluate the app before unlocking.",
      ],
    },
    {
      heading: "4. Payments",
      paragraphs: [
        "All payments are processed by Razorpay. Smart Score never stores your card, UPI, or bank account details — that data goes directly to Razorpay's secure checkout.",
      ],
    },
    {
      heading: "5. Accuracy of content",
      paragraphs: [
        "Question rankings, AI study reports, and AI-generated model papers are built from historical past-paper data and AI analysis. They're designed to guide your revision priorities, not to predict your exact exam paper. Always cross-check against your official syllabus and your institution's guidance, and use your own judgement — Smart Score isn't a substitute for attending class or reading your textbook.",
      ],
    },
    {
      heading: "6. Acceptable use",
      list: [
        "Don't share your login with others, try to bypass the device/session limits, or automate/scrape the app.",
        "Don't resell, redistribute, or publicly republish Smart Score's question rankings, AI reports, or model papers.",
        "Don't attempt to disrupt the service or access data that isn't yours.",
      ],
    },
    {
      heading: "7. Intellectual property",
      paragraphs: [
        "Smart Score's ranking engine, study analytics, AI-generated reports, model papers, and app design are owned by us. Original past-paper questions belong to their respective universities and institutions; Smart Score indexes and analyses them for educational exam preparation and study guidance, with free public access supported by advertising on student study pages and optional paid study tools.",
      ],
    },
    {
      heading: "8. Suspension and termination",
      paragraphs: [
        "We may suspend or terminate accounts that violate these terms, engage in fraud or payment abuse, or repeatedly trigger our unusual-activity security checks. You can stop using Smart Score at any time.",
      ],
    },
    {
      heading: "9. Disclaimer and limitation of liability",
      paragraphs: [
        "Smart Score is provided \"as is\". We don't guarantee that any specific question will appear in your exam, that AI-generated content is error-free, or that the service will be uninterrupted. To the maximum extent permitted by law, we aren't liable for exam outcomes or indirect damages arising from use of the app.",
      ],
    },
    {
      heading: "10. Governing law",
      paragraphs: [`These terms are governed by the laws of India, subject to the jurisdiction of ${LEGAL_ENTITY.jurisdiction}.`],
    },
    {
      heading: "11. Changes to these terms",
      paragraphs: [
        "We may update these terms as the product evolves. We'll update the \"last updated\" date above when we do; continuing to use Smart Score after a change means you accept the revised terms.",
      ],
    },
    {
      heading: "12. Contact us",
      paragraphs: [`Questions about these terms? Email us at ${LEGAL_ENTITY.supportEmail}.`],
    },
  ],
};

export const REFUND_POLICY = {
  title: "Refund & Cancellation Policy",
  lastUpdated: LEGAL_LAST_UPDATED,
  intro:
    "Subject unlocks and search-credit packs are prepaid, one-time digital purchases — there's no recurring subscription to cancel. This page explains when a refund is possible and how to request one.",
  sections: [
    {
      heading: "1. Subject unlocks",
      list: [
        "Access is granted immediately after a successful payment, so unlocks are refundable only in limited cases: an accidental/duplicate purchase, a payment that was charged but access wasn't granted, or a request made within 24 hours of purchase where the subject's paid content hasn't been substantially accessed yet.",
        "Once you've made meaningful use of a subject's paid content (e.g. viewed the full question bank, opened model papers, or read multiple past papers beyond the free preview), that unlock is no longer eligible for a refund.",
      ],
    },
    {
      heading: "2. Search credits",
      paragraphs: [
        "Purchased search-credit packs don't expire, but are non-refundable once bought — except for a genuine payment error (duplicate charge, credits not added after a successful payment).",
      ],
    },
    {
      heading: "3. How to request a refund",
      paragraphs: [
        "Open Subscriptions in the app, find the payment in your billing history, and submit a payment query with category \"Refund request\" (or \"Wrong amount charged\" / \"Service not activated\" if that fits better). Our team reviews these manually and will follow up by email or in-app.",
      ],
    },
    {
      heading: "4. Failed or duplicate payments",
      paragraphs: [
        "If money was deducted but your subject wasn't unlocked or credits weren't added, this is usually a temporary sync delay — check back after a few minutes. If it still hasn't resolved within 24 hours, submit a payment query as described above and we'll investigate and refund if the charge didn't go through correctly on our end.",
      ],
    },
    {
      heading: "5. No recurring billing",
      paragraphs: [
        "Smart Score doesn't run auto-renewing subscriptions today — every unlock and credit pack is a one-time payment for a fixed validity period or credit balance. There's nothing to \"cancel\"; access simply ends when its validity period runs out, and you're never charged again automatically.",
      ],
    },
    {
      heading: "6. Processing time",
      paragraphs: [
        "Approved refunds are processed back to your original payment method via Razorpay and typically reflect within 5–7 business days, depending on your bank.",
      ],
    },
    {
      heading: "7. Contact us",
      paragraphs: [`Questions about a payment or refund? Email us at ${LEGAL_ENTITY.supportEmail} or use the payment query form on the Subscriptions page.`],
    },
  ],
};
