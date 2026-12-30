# VTU syllabus provenance fixtures

These are read-only public syllabus snapshots from the authorized staging `student-page-data` endpoint, captured on 30 December 2026. They contain syllabus text, not exam question papers, question-bank records, user data or credentials.

The four exact course/scheme combinations were checked against official documents linked from <https://vtu.ac.in/b-e-scheme-syllabus/>:

- 2022 BCS302 and BCS403: <https://vtu.ac.in/pdf/2022_3to8/2csessyll.pdf>
- 2025 1BCS303: <https://vtu.ac.in/pdf/2025syll3to8/34cscommsyll.pdf>
- 2025 1BCS402: <https://vtu.ac.in/pdf/2025syll3to8/4csesyll.pdf>

All five module bodies for each course matched the corresponding official PDF after removing PDF header/footer noise, typography and whitespace. The receipts preserve exact stored-content SHA-256 digests. The UI uses the standard Web Crypto digest to ensure a verified badge applies only to this exact reviewed content. An altered body, wrong course, wrong scheme or missing browser capability is not verified. References and verification dates are attribution, not access authorization.

This is **not a verification of the whole syllabus catalog**. Other courses must remain explicitly unverified until separately checked. In particular, never remove a 2025 course-code prefix or infer course identity from its number: 2022 DBMS is BCS403, while 2025 DBMS is 1BCS402 and 1BCS403 is Computer Networks.
