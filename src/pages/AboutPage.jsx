import { Link } from "react-router-dom";
import SmartScoreLogo from "../components/core/SmartScoreLogo";
import { ROUTES } from "../routes/paths";
import "../styles/component/PublicInfoPage.scss";

export default function AboutPage() {
  return (
    <article className="public-info-page">
      <header className="public-info-page__hero">
        <div className="public-info-page__eyebrow">About Smart Score</div>
        <h1>Study smarter with the questions most likely to matter.</h1>
        <p className="public-info-page__lead">
          Smart Score helps VTU engineering students turn past-paper patterns into a practical revision plan.
          We organise recurring questions, topics, keywords, syllabus matches, and paper previews in one calm workspace.
        </p>
      </header>

      <section className="public-info-page__grid" aria-label="What Smart Score offers">
        <div className="public-info-page__card">
          <span className="public-info-page__card-kicker">01</span>
          <h2>Built around real exam patterns</h2>
          <p>We analyse available VTU past-paper questions so students can see repetition, subject coverage, and useful revision priorities.</p>
        </div>
        <div className="public-info-page__card">
          <span className="public-info-page__card-kicker">02</span>
          <h2>Made for focused revision</h2>
          <p>Browse public question insights, previous-paper previews, syllabus search, and the VTU CGPA calculator without unnecessary friction.</p>
        </div>
        <div className="public-info-page__card">
          <span className="public-info-page__card-kicker">03</span>
          <h2>Always a study aid, not a promise</h2>
          <p>Predictions and AI-generated reports guide revision priorities. They do not guarantee what will appear in an examination.</p>
        </div>
      </section>

      <section className="public-info-page__section">
        <h2>Our coverage</h2>
        <p>Smart Score currently focuses on VTU 2022 and 2025 scheme subjects across major engineering branches and common first-year subjects. New papers and subject coverage are added progressively.</p>
        <div className="public-info-page__actions">
          <Link to={ROUTES.dashboard} className="public-info-page__primary-action">Explore the subject catalog</Link>
          <Link to={ROUTES.contact} className="public-info-page__secondary-action">Suggest a missing subject</Link>
        </div>
      </section>

      <section className="public-info-page__trust">
        <SmartScoreLogo markSize={32} />
        <div>
          <h2>Questions or feedback?</h2>
          <p>Tell us what would make Smart Score more useful for your branch, semester, or study routine.</p>
        </div>
      </section>
    </article>
  );
}
