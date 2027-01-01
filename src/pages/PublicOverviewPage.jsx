import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import SearchableSelect from "../components/core/SearchableSelect";
import { useAuth } from "../context/AuthContext";
import {
  PUBLIC_VTU_PROGRAM_ID,
  PUBLIC_VTU_UNIVERSITY_ID,
  useSelectedSubject,
} from "../context/SelectedSubjectContext";
import {
  useGetPublicVtuBranchesQuery,
  useGetPublicVtuSemestersQuery,
  useGetPublicVtuSubjectsQuery,
} from "../store/contentApi";
import { ROUTES } from "../routes/paths";
import "../styles/component/PublicOverviewPage.scss";
import {
  ALL_SCHEMES,
  branchId,
  filterPublicSubjects,
  getDefaultBranchId,
  getDefaultSemester,
  getSchemeOptions,
  subjectCodeShort,
  subjectLabel,
  subjectSchemes,
  resetBrowseFilters,
} from "../utils/publicVtuBrowse";

function SkeletonCards() {
  return (
    <div className="public-overview__subject-list" aria-hidden="true">
      {["one", "two", "three", "four"].map((card) => (
        <div className="public-overview__subject public-overview__subject--skeleton" key={card}>
          <span />
          <span />
          <span />
        </div>
      ))}
    </div>
  );
}

export default function PublicOverviewPage() {
  const { user } = useAuth();
  const {
    branchId: selectedBranchId,
    setBranchId,
    programId,
    setProgramId,
    universityId,
    setUniversityId,
    semester: selectedSemester,
    setSemester,
    subject: selectedSubject,
    setSubject,
    selectionReady,
  } = useSelectedSubject();
  const [search, setSearch] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState("");
  const [scheme, setScheme] = useState(ALL_SCHEMES);

  const {
    currentData: branches = [],
    isFetching: branchesLoading,
    error: branchesError,
    refetch: refetchBranches,
  } = useGetPublicVtuBranchesQuery();
  const defaultBranchId = getDefaultBranchId(branches);
  const activeBranchId = branches.some((branch) => branchId(branch) === selectedBranchId)
    ? selectedBranchId
    : defaultBranchId;

  useEffect(() => {
    if (!selectionReady || !activeBranchId) return;
    if (selectedBranchId !== activeBranchId) setBranchId(activeBranchId);
    if (!user) {
      if (programId !== PUBLIC_VTU_PROGRAM_ID) setProgramId(PUBLIC_VTU_PROGRAM_ID);
      if (universityId !== PUBLIC_VTU_UNIVERSITY_ID) setUniversityId(PUBLIC_VTU_UNIVERSITY_ID);
    }
  }, [activeBranchId, programId, selectionReady, selectedBranchId, setBranchId, setProgramId, setUniversityId, universityId, user]);

  const {
    currentData: semesters = [],
    isFetching: semestersLoading,
    error: semestersError,
    refetch: refetchSemesters,
  } = useGetPublicVtuSemestersQuery(
    { branchId: activeBranchId },
    { skip: !activeBranchId },
  );
  const defaultSemester = getDefaultSemester(semesters);
  const activeSemester = semesters.some((value) => String(value) === String(selectedSemester))
    ? String(selectedSemester)
    : defaultSemester;

  useEffect(() => {
    if (!selectionReady || !activeSemester) return;
    const nextSemester = Number(activeSemester);
    if (selectedSemester !== nextSemester) {
      setSemester(nextSemester);
      if (selectedSubject && Number(selectedSubject.semester) !== nextSemester) setSubject(null);
    }
  }, [activeSemester, selectedSemester, selectedSubject, selectionReady, setSemester, setSubject]);

  const {
    currentData: subjects = [],
    isFetching: subjectsLoading,
    error: subjectsError,
    refetch: refetchSubjects,
  } = useGetPublicVtuSubjectsQuery(
    { branchId: activeBranchId, semester: Number(activeSemester), search: submittedSearch },
    { skip: !activeBranchId || !activeSemester },
  );

  const schemeOptions = useMemo(() => getSchemeOptions(subjects, scheme), [subjects, scheme]);
  const activeScheme = scheme;
  const filteredSubjects = useMemo(
    () => filterPublicSubjects(subjects, { search: submittedSearch, scheme: activeScheme }),
    [activeScheme, submittedSearch, subjects],
  );
  const catalogError = branchesError || (activeBranchId && semestersError) || (activeBranchId && activeSemester && subjectsError);
  const hasActiveFilters = Boolean(search.trim() || submittedSearch || activeScheme);
  const selectedBranch = branches.find((branch) => branchId(branch) === activeBranchId);

  function applyBranchChange(value) {
    setBranchId(value || null);
    if (!user) {
      setProgramId(PUBLIC_VTU_PROGRAM_ID);
      setUniversityId(PUBLIC_VTU_UNIVERSITY_ID);
    }
    setSearch("");
    setSubmittedSearch("");
    setScheme(ALL_SCHEMES);
  }

  function handleSemesterChange(value) {
    const nextSemester = Number(value);
    if (Number.isFinite(nextSemester) && nextSemester !== selectedSemester) {
      setSemester(nextSemester);
      setSubject(null);
    }
    setSearch("");
    setSubmittedSearch("");
    setScheme(ALL_SCHEMES);
  }

  function handleSearch(event) {
    event.preventDefault();
    setSubmittedSearch(search.trim().slice(0, 80));
  }

  function clearFilters() {
    const nextFilters = resetBrowseFilters();
    setSearch(nextFilters.search);
    setSubmittedSearch(nextFilters.search);
    setScheme(nextFilters.scheme);
  }

  function retryCatalog() {
    if (subjectsError && activeBranchId && activeSemester) {
      refetchSubjects();
      return;
    }
    if (semestersError && activeBranchId) {
      refetchSemesters();
      return;
    }
    refetchBranches();
  }

  function selectSubject(subject) {
    setSemester(Number(activeSemester));
    setSubject({ ...subject, branch_id: activeBranchId, semester: Number(activeSemester) });
  }

  const branchLabel = selectedBranch?.name || "Selected branch";

  return (
    <div className="public-overview" tabIndex="0" role="region" aria-label="Public VTU catalog">
      <main className="public-overview__main">
        <section className="public-overview__intro" aria-labelledby="public-overview-title">
          <div>
            <p className="public-overview__eyebrow">VTU · Bachelor of Engineering</p>
            <h1 id="public-overview-title">Browse your VTU subjects.</h1>
            <p>Choose your branch, semester and scheme. No sign-in needed.</p>
          </div>
          <div className="public-overview__intro-note">
            <span className="public-overview__intro-note-dot" aria-hidden="true" />
            No account needed to browse
          </div>
        </section>

        {catalogError ? (
          <div className="public-overview__notice" role="alert">
            <div>
              <p className="public-overview__notice-title">We couldn&apos;t load the public catalog.</p>
              <p>Try again in a moment. Your browsing selections will stay on this page.</p>
            </div>
            <button type="button" onClick={retryCatalog}>Try again</button>
          </div>
        ) : null}

        <section className="public-overview__workspace" aria-label="Catalog browser">
          <aside className="public-overview__filters" aria-labelledby="public-filter-title">
            <div className="public-overview__filters-heading">
              <div>
                <p className="public-overview__section-label">Choose your path</p>
                <h2 id="public-filter-title">Catalog filters</h2>
              </div>
              <span className="public-overview__scope">VTU B.E.</span>
            </div>

            <label className="public-overview__field" htmlFor="public-branch-select">
              <span>Branch</span>
              <SearchableSelect
                id="public-branch-select"
                displayValue={selectedBranch ? `${selectedBranch.name}${selectedBranch.code ? ` (${selectedBranch.code})` : ""}` : ""}
                onChange={(option) => applyBranchChange(option?.value ?? "")}
                options={branches.map((branch) => ({
                  value: branchId(branch),
                  label: `${branch.name}${branch.code ? ` (${branch.code})` : ""}`,
                }))}
                getOptionKey={(option) => option.value}
                getOptionLabel={(option) => option.label}
                placeholder={branchesLoading ? "Loading branches…" : branchesError ? "Branches unavailable" : "Search branches…"}
                disabled={branchesLoading || branches.length === 0 || Boolean(branchesError)}
                selectionAsPlaceholder
                emptyListMessage="No branch matches."
                className="public-overview__select"
              />
            </label>

            <fieldset className="public-overview__choice-group">
              <legend>Semester</legend>
              {semestersLoading ? (
                <p className="public-overview__field-status" role="status">Loading semester options…</p>
              ) : semestersError ? (
                <p className="public-overview__field-status">Semester options are unavailable.</p>
              ) : semesters.length ? (
                <div className="public-overview__chips" aria-label="Available semesters">
                  {semesters.map((value) => {
                    const valueString = String(value);
                    return (
                      <button
                        type="button"
                        className="public-overview__chip public-overview__chip--semester"
                        key={valueString}
                        aria-label={`Semester ${valueString}`}
                        aria-pressed={activeSemester === valueString}
                        disabled={!activeBranchId}
                        onClick={() => handleSemesterChange(valueString)}
                      >
                        {valueString}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="public-overview__field-status">
                  {activeBranchId ? "No semesters are listed for this branch." : "Choose a branch first."}
                </p>
              )}
            </fieldset>

            <fieldset className="public-overview__choice-group">
              <legend>Scheme</legend>
              {schemeOptions.length ? (
                <div className="public-overview__chips" aria-label="Available schemes">
                  <button
                    type="button"
                    className="public-overview__chip"
                    aria-pressed={activeScheme === ALL_SCHEMES}
                    disabled={!activeSemester || subjectsLoading}
                    onClick={() => setScheme(ALL_SCHEMES)}
                  >
                    All schemes
                  </button>
                  {schemeOptions.map((schemeName) => (
                    <button
                      type="button"
                      className="public-overview__chip"
                      key={schemeName}
                      aria-pressed={activeScheme === schemeName}
                      disabled={!activeSemester || subjectsLoading}
                      onClick={() => setScheme(schemeName)}
                    >
                      {schemeName}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="public-overview__field-status">
                  {subjectsLoading ? "Loading schemes from subjects…" : "Schemes appear when subjects are available."}
                </p>
              )}
            </fieldset>

            <p className="public-overview__filter-note">Switch branches or semesters to explore more subjects.</p>
          </aside>

          <section className="public-overview__results" aria-labelledby="public-results-title">
            <div className="public-overview__results-heading">
              <div>
                <p className="public-overview__section-label">Current selection</p>
                <h2 id="public-results-title">
                  {activeBranchId && activeSemester ? `Semester ${activeSemester} subjects` : "Subject catalog"}
                </h2>
                <p className="public-overview__results-context">
                  {activeBranchId && activeSemester ? `${branchLabel} · Semester ${activeSemester}` : "Select a branch and semester to begin"}
                </p>
              </div>
              <span className="public-overview__result-count" aria-live="polite">
                {subjectsLoading ? "Loading…" : activeBranchId && activeSemester && !subjectsError ? `${filteredSubjects.length} shown` : "—"}
              </span>
            </div>

            {activeBranchId && activeSemester ? (
              <>
                <form className="public-overview__search-bar" onSubmit={handleSearch}>
                  <label htmlFor="public-subject-search">Search this semester</label>
                  <div className="public-overview__search-row">
                    <input
                      id="public-subject-search"
                      type="search"
                      value={search}
                      onChange={(event) => setSearch(event.target.value.slice(0, 80))}
                      maxLength={80}
                      placeholder="Search by subject name or code"
                    />
                    <button type="submit">Search</button>
                    <button type="button" onClick={clearFilters} disabled={!hasActiveFilters}>Clear filters</button>
                  </div>
                </form>

                {subjectsError ? (
                  <div className="public-overview__empty-state" role="status">
                    <h3>Subjects couldn&apos;t load.</h3>
                    <p>Your selection is saved. Please try loading this semester again.</p>
                    <button type="button" onClick={retryCatalog}>Try again</button>
                  </div>
                ) : subjectsLoading ? (
                  <div className="public-overview__loading" role="status">
                    <span className="public-overview__sr-only">Loading subjects</span>
                    <SkeletonCards />
                  </div>
                ) : subjects.length === 0 && !submittedSearch && !activeScheme ? (
                  <div className="public-overview__empty-state" role="status">
                    <span className="public-overview__empty-icon" aria-hidden="true">—</span>
                    <h3>No subjects are listed yet.</h3>
                    <p>The catalog has no subject metadata for this branch and semester.</p>
                  </div>
                ) : filteredSubjects.length === 0 ? (
                  <div className="public-overview__empty-state" role="status">
                    <span className="public-overview__empty-icon" aria-hidden="true">⌕</span>
                    <h3>No subjects match these filters.</h3>
                    <p>Try another subject name, code or scheme, or clear your filters.</p>
                    <button type="button" onClick={clearFilters}>Clear filters</button>
                  </div>
                ) : (
                  <ul className="public-overview__subject-list" aria-label="Available subjects" tabIndex={0}>
                    {filteredSubjects.map((subjectRow) => {
                      const label = subjectLabel(subjectRow);
                      const code = subjectCodeShort(subjectRow);
                      const schemes = subjectSchemes(subjectRow);
                      return (
                        <li key={subjectRow.id || `${label}-${code}`}>
                          <article className="public-overview__subject">
                            <div className="public-overview__subject-main">
                              {code && code !== label ? <p className="public-overview__subject-code">{code}</p> : null}
                              <h3>{label}</h3>
                            </div>
                            {schemes.length ? (
                              <div className="public-overview__schemes" aria-label={`Schemes for ${label}`}>
                                {schemes.map((schemeName) => <span key={`${label}-${schemeName}`}>{schemeName}</span>)}
                              </div>
                            ) : null}
                            <div className="public-overview__subject-actions">
                              <Link
                                className="public-overview__view-questions"
                                data-testid="public-open-subject"
                                to={ROUTES.mostAppeared}
                                state={{
                                  fromPublicOverview: true,
                                  publicCatalog: { search: submittedSearch, scheme: activeScheme, page: 1 },
                                }}
                                onClick={() => selectSubject(subjectRow)}
                              >
                                View questions
                              </Link>
                            </div>
                          </article>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            ) : branches.length === 0 && !branchesLoading && !branchesError ? (
              <div className="public-overview__empty-state" role="status">
                <span className="public-overview__empty-icon" aria-hidden="true">—</span>
                <h3>No branches are available.</h3>
                <p>There is no VTU branch metadata to browse right now.</p>
              </div>
            ) : (
              <div className="public-overview__empty-state public-overview__empty-state--start" role="status">
                <span className="public-overview__empty-icon" aria-hidden="true">⌁</span>
                <h3>Your catalog starts here.</h3>
                <p>Select a branch, then choose one of its available semesters.</p>
              </div>
            )}
          </section>
        </section>

        <p className="public-overview__footnote">
          Browsing the catalog does not create an account. Sign in remains optional for existing account-only features.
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
