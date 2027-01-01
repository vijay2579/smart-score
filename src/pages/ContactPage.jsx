import { Link } from "react-router-dom";
import { ROUTES } from "../routes/paths";
import "../styles/component/PublicInfoPage.scss";

const SUPPORT_EMAIL = "ashwinidn1994@gmail.com";

export default function ContactPage() {
  return (
    <article className="public-info-page">
      <header className="public-info-page__hero">
        <div className="public-info-page__eyebrow">Contact Smart Score</div>
        <h1>We’re here to help you study better.</h1>
        <p className="public-info-page__lead">
          Contact us about missing subjects, incorrect paper metadata, account or payment questions, accessibility, or privacy requests.
        </p>
      </header>

      <section className="public-info-page__contact-card">
        <div>
          <span className="public-info-page__card-kicker">Support email</span>
          <h2>{SUPPORT_EMAIL}</h2>
          <p>For a faster response, include your VTU subject code, scheme, semester, and a short description of the issue. Please do not send passwords or payment card details.</p>
        </div>
        <a className="public-info-page__primary-action" href={`mailto:${SUPPORT_EMAIL}`}>Email Smart Score</a>
      </section>

      <section className="public-info-page__grid public-info-page__grid--two">
        <div className="public-info-page__card">
          <span className="public-info-page__card-kicker">Content help</span>
          <h2>Missing or incorrect subject?</h2>
          <p>Share the subject code, branch, semester, scheme, and a link or description of the paper so we can investigate it.</p>
        </div>
        <div className="public-info-page__card">
          <span className="public-info-page__card-kicker">Privacy help</span>
          <h2>Need a data request?</h2>
          <p>Use the same email for access, correction, deletion, or advertising-preference questions. We handle these requests manually.</p>
        </div>
      </section>

      <div className="public-info-page__actions">
        <Link to={ROUTES.about} className="public-info-page__secondary-action">Read about Smart Score</Link>
        <Link to={ROUTES.privacyPolicy} className="public-info-page__secondary-action">Review the Privacy Policy</Link>
      </div>
    </article>
  );
}
