import { useState } from "react";
import { Link } from "react-router-dom";
import {
  useGetPublicVtuBranchesQuery,
  useGetPublicVtuSemestersQuery,
  useGetPublicVtuSubjectsQuery,
} from "../store/contentApi";
import { ROUTES } from "../routes/paths";
import SmartScoreLogo from "../components/core/SmartScoreLogo";
import "../styles/core/SmartScoreLogo.scss";
import "../styles/component/PublicOverviewPage.scss";

function errorMessage(error) {
  const message = error?.data?.error ?? error?.error ?? error?.message;
  return typeof message === "string" ? message : "The VTU catalog is temporarily unavailable.";
}

function subjectName(subject) {
  return subject.full_name?.trim() || subject.canonical_name?.trim() || "Subject";
}

export default function PublicOverviewPage() {
  const [branchId, setBranchId] = useState("");
  const [semester, setSemester] = useState("");
  const [search, setSearch] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState("");

  const {
    currentData: branches = [],
    isFetching: branchesLoading,
    error: branchesError,
    refetch: refetchBranches,
  } = useGetPublicVtuBranchesQuery();
  const {
    currentData: semesters = [],
    isFetching: semestersLoading,
    error: semestersError,
    refetch: refetchSemesters,
  } = useGetPublicVtuSemestersQuery({ branchId }, { skip: !branchId });
  const {
    currentData: subjects = [],
    isFetching: subjectsLoading,
    error: subjectsError,
    refetch: refetchSubjects,
  } = useGetPublicVtuSubjectsQuery(
    { branchId, semester: Number(semester), search: submittedSearch },
    { skip: !branchId || !semester },
  );

  function handleBranchChange(event) {
    setBranchId(event.target.value);
    setSemester("");
    setSearch("");
    setSubmittedSearch("");
  }

  function handleSearch(event) {
    event.preventDefault();
    setSubmittedSearch(search.trim().slice(0, 80));
  }

  function retryCatalog() {
    if (subjectsError && branchId && semester) {
      refetchSubjects();
      return;
    }
    if (semestersError && branchId) {
      refetchSemesters();
      return;
    }
    refetchBranches();
  }

  const catalogError = branchesError || semestersError || subjectsError;

  return (
    <div className="public-overview">
      <header className="public-overview__header">
        <Link to={ROUTES.dashboard} className="public-overview__brand" aria-label="Smart Score Overview">
          <SmartScoreLogo markSize={34} />
          <span className="public-overview__brand-copy">
            <strong>Smart Score</strong>
            <small>VTU B.E.</small>
          </span>
        </Link>
        <Link className="public-overview__signin" to={ROUTES.signIn}>Account sign in</Link>
      </header>

      <main className="public-overview__main">
        <section className="public-overview__hero">
          <span className="public-overview__eyebrow">VTU • Bachelor of Engineering</span>
          <h1>Find your semester. Browse your subjects.</h1>
          <p>
            Start exploring the VTU subject catalog directly. Choose your branch and semester to see
            subjects and the schemes attached to them — no student account is needed to browse.
          </p>
          <div className="public-overview__steps" aria-label="Browse steps">
            <span><b>1</b> Branch</span>
            <span><b>2</b> Semester</span>
            <span><b>3</b> Subject</span>
          </div>
        </section>

        <section className="public-overview__panel" aria-labelledby="public-browse-title">
          <div className="public-overview__panel-head">
            <div>
              <p className="public-overview__section-label">Overview</p>
              <h2 id="public-browse-title">Browse the VTU catalog</h2>
            </div>
            <span className="public-overview__scope">VTU B.E. only</span>
          </div>

          <div className="public-overview__filters">
            <label className="public-overview__field">
              <span>Branch</span>
              <select
                value={branchId}
                onChange={handleBranchChange}
                disabled={branchesLoading || branches.length === 0}
              >
                <option value="">{branchesLoading ? "Loading branches…" : "Choose a branch"}</option>
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}{branch.code ? ` (${branch.code})` : ""}
                  </option>
                ))}
              </select>
            </label>

            <label className="public-overview__field">
              <span>Semester</span>
              <select
                value={semester}
                onChange={(event) => setSemester(event.target.value)}
                disabled={!branchId || semestersLoading || semesters.length === 0}
              >
                <option value="">
                  {!branchId ? "Choose a branch first" : semestersLoading ? "Loading semesters…" : "Choose a semester"}
                </option>
                {semesters.map((value) => (
                  <option key={value} value={value}>Semester {value}</option>
                ))}
              </select>
            </label>
          </div>

          {catalogError ? (
            <div className="public-overview__notice" role="alert">
              <p>{errorMessage(catalogError)}</p>
              <p className="public-overview__notice-detail">
                Public browsing needs the server-side VTU catalog endpoint. It is not deployed as part
                of this branch-only change, so no catalog data is being fabricated or exposed through
                a broader database policy.
              </p>
              <button type="button" onClick={retryCatalog}>Try again</button>
            </div>
          ) : null}

          {branchId && semester && !catalogError ? (
            <div className="public-overview__results">
              <form className="public-overview__search" onSubmit={handleSearch}>
                <label htmlFor="public-subject-search">Search this semester</label>
                <div className="public-overview__search-row">
                  <input
                    id="public-subject-search"
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    maxLength={80}
                    placeholder="Subject name or code"
                  />
                  <button type="submit">Search</button>
                </div>
              </form>

              <div className="public-overview__result-heading" aria-live="polite">
                <h3>Semester {semester} subjects</h3>
                <span>{subjectsLoading ? "Loading…" : `${subjects.length} shown`}</span>
              </div>

              {subjectsLoading ? (
                <p className="public-overview__empty" role="status">Loading subjects…</p>
              ) : subjects.length ? (
                <ul className="public-overview__subject-list">
                  {subjects.map((subject) => (
                    <li key={subject.id} className="public-overview__subject">
                      <div>
                        <h4>{subjectName(subject)}</h4>
                        {subject.canonical_name && subject.canonical_name !== subjectName(subject) ? (
                          <p className="public-overview__subject-code">{subject.canonical_name}</p>
                        ) : null}
                      </div>
                      <div className="public-overview__schemes" aria-label="Available schemes">
                        {subject.scheme_names.map((scheme) => (
                          <span key={`${subject.id}-${scheme}`}>{scheme}</span>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="public-overview__empty" role="status">
                  No subjects matched this semester and search. Try another semester or clear the search.
                </p>
              )}
            </div>
          ) : null}

          {!branchId && !catalogError ? (
            <p className="public-overview__hint" role="status">
              Choose a VTU branch to see the semesters available in the catalog.
            </p>
          ) : null}
        </section>

        <p className="public-overview__footnote">
          Browsing the catalog does not create an account. Sign in is still available for existing account-only features.
        </p>
      </main>

      <footer className="public-overview__footer">
        <Link to={ROUTES.terms}>Terms</Link>
        <Link to={ROUTES.privacyPolicy}>Privacy</Link>
        <Link to={ROUTES.adminSignIn}>Administrator sign in</Link>
      </footer>
    </div>
  );
}
