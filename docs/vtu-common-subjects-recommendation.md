# VTU common-subject implementation recommendation

The simplest safe solution is to maintain a curated VTU common-subject catalog and use it as an upload-routing layer. Do not merge subjects only because their names look similar. VTU publishes both explicitly common courses and branch-specific courses with different codes or syllabi.

## What the official VTU pages show

VTU’s official UG scheme page lists a separate **3rd to 8th semester Common Courses 2025 scheme** section. It includes courses such as `1BMATDIP310`, `1BMATDIP410`, `1BPE309`, `1BPE409`, `1BNSS309`, `1BNSS409`, `1BYOG309`, `1BYOG409`, `1BMUS309`, `1BMUS409`, and `1BCP308`. [1]

The same official page lists a **Common Syllabus for 3rd to 8th semester 2022 scheme**. Examples include `BSCK307`, NSS, Physical Education, Yoga, Music, `BBOK407`, `BBOC407`, `BUHK408`, `BRMK557`, `BESK508`, and `BIKS609`. It also lists stream-specific mathematics such as `BCM301`, `BCX301`, `BEC301`, and `BEE301`. These are related to the common-course catalog, but they are not one universal subject code. [1]

The official 2022 ECE syllabus demonstrates the same pattern. It contains ECE-specific codes such as `BMATEC301`, `BEC401`, and `BEC403`. [2] The official 2025 ECE scheme uses a different code family such as `1BMATEC301`, `1BEC302`, `1BEC303`, and `1BEC304`. [3]

VTU also publishes separate equivalence material for 2021-to-2022 scheme transitions and identifies a dedicated common-course download. That equivalence material is useful for curriculum transitions, but it should not be interpreted as proof that every similarly named course is shared between branches. [4]

## Recommended data model

Add a small, admin-managed catalog rather than changing the entire subject model immediately.

```text
vtu_common_subject_group
------------------------
id
university_id
program_id
scheme_id
canonical_name
canonical_subject_id      -- nullable until linked to an existing subject
source_url
source_document_hash
source_kind               -- official_common | admin_verified | equivalence
verification_status       -- draft | verified | rejected
notes
created_at
updated_at

vtu_common_subject_code
-----------------------
id
group_id
branch_id                 -- nullable when the code is common to every branch
subject_id                -- nullable until linked to an existing subject
code
code_normalized
full_name
semester
source_page
verification_status
created_at
updated_at
```

The group is the shared identity. The code rows retain the branch-specific code and name. This supports both of these cases:

```text
2022 scheme / common course
  group: National Service Scheme
  codes: BNSK359, BNSK459, BNSK559, BNSK658

2022 scheme / branch-specific variants
  group: Mathematics for third semester
  CSE: BCX301
  ECE: BEC301
  EEE: BEE301
```

The second example should be grouped only after confirming that the university intends those courses to share question-bank content. Similar titles alone are not enough.

## Upload experience

When an admin uploads a paper, keep the current folder and metadata flow. Add a **Common subject group** step after the scheme and branch are known.

1. Read the scheme, branch, semester, and printed subject code.
2. Search `vtu_common_subject_code` using normalized code, scheme, branch, and semester.
3. If there is one verified match, show the canonical subject and all mapped branch contexts.
4. Let the admin confirm the match before processing.
5. Store the paper against the canonical subject and exact curriculum code.
6. Make the paper visible in every branch attached to the verified group.
7. If there is no verified match or there are multiple candidates, require manual selection instead of guessing.

The UI should show something like:

```text
Detected: BNSK359
Scheme: 2022
Semester: 3
Common subject: National Service Scheme
Visible for: CSE, ECE, EEE, ISE, and other verified branches
[Confirm] [Choose another subject] [Create mapping]
```

## Why this is better than directly merging subjects

This approach keeps existing subject IDs, papers, subscriptions, pricing, and reports intact. It adds shared-course knowledge without requiring an immediate rewrite of every query that currently relies on `subject.branch_id`.

It also provides an audit trail. Each mapping can record the official VTU source URL, source page, verification status, and the admin who approved it. Incorrect mappings can be disabled without deleting question-bank data.

A canonical subject can be introduced gradually. For new verified common groups, the group can point to one canonical subject. Existing branch-specific subjects can remain separate until their content and references are reviewed.

## Seed data strategy

Seed only the courses that VTU explicitly labels as common first. For the 2022 scheme, the initial verified catalog can start with the common-course entries published on the official VTU page, including `BSCK307`, NSS, Physical Education, Yoga, Music, `BBOK407`, `BBOC407`, `BUHK408`, `BRMK557`, `BESK508`, and `BIKS609`. [1]

For the 2025 scheme, start with the official common-course entries including `1BMATDIP310`, `1BMATDIP410`, `1BPE309`, `1BPE409`, `1BNSS309`, `1BNSS409`, `1BYOG309`, `1BYOG409`, `1BMUS309`, `1BMUS409`, and `1BCP308`. [1]

Do not initially auto-group branch-specific pairs such as `BCX301`, `BEC301`, and `BEE301`. Store them as candidate equivalences with `verification_status = 'draft'` until the syllabus content and app product decision confirm that questions should be shared.

## Implementation sequence

1. Add the two catalog tables and indexes in a new migration.
2. Add RLS that permits authenticated users to read verified mappings and restricts writes to admins or service-role functions.
3. Seed the official common-course rows with their source URL and scheme.
4. Add an admin page for verifying, rejecting, and editing mappings.
5. Add a lookup RPC for upload resolution.
6. Add a confirmation panel to the admin upload flow.
7. Update subject discovery to include verified common groups.
8. Add tests for one paper appearing in all mapped branches exactly once.

The first migration should be additive. It should not drop `subject.branch_id`, remove the existing `subject_alias` constraint, or invoke `admin_merge_subjects`.

## Decision

Use a **verified common-subject catalog plus upload-time confirmation**. This is simpler than a full immediate subject-ownership rewrite and safer than automatically merging subjects by code or title. The catalog can later become the authoritative source for canonical shared subjects after the mappings have been reviewed through real uploads.

## References

[1]: https://vtu.ac.in/b-e-scheme-syllabus/ "VTU UG Scheme & Syllabus"
[2]: https://vtu.ac.in/pdf/2022_3to8/2etsyll.pdf "VTU 2022 ECE/ETE syllabus"
[3]: https://vtu.ac.in/pdf/2025syll3to8/34ecsch.pdf "VTU 2025 ECE scheme"
[4]: https://vtu.ac.in/course-subject-equivalences/ "VTU Course/Subject Equivalences"
