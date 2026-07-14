import "../../styles/core/LegalPage.scss";

// Generic renderer for the Privacy / Terms / Refund policy pages — see
// src/data/legalContent.js for the actual copy. Kept content-agnostic
// so all three pages share one layout/typography instead of three
// near-duplicate page components.
export default function LegalPage({ content }) {
  const { title, lastUpdated, intro, sections } = content;

  return (
    <article className="legal-page">
      <header className="legal-page__header">
        <h1 className="legal-page__title">{title}</h1>
        <p className="legal-page__updated">Last updated: {lastUpdated}</p>
        {intro && <p className="legal-page__intro">{intro}</p>}
      </header>

      {sections.map((section) => (
        <section key={section.heading} className="legal-page__section">
          <h2 className="legal-page__heading">{section.heading}</h2>
          {section.paragraphs?.map((paragraph, index) => (
            <p key={index} className="legal-page__paragraph">
              {paragraph}
            </p>
          ))}
          {section.list && (
            <ul className="legal-page__list">
              {section.list.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </article>
  );
}
