-- June/July 2026 exam: first-year students sit the 2025-scheme (1B*) semester 1
-- syllabus. The master-zip loader also wrote the same PDFs under 2022-scheme
-- first-year codes and as semester 2, which made Paper coverage expect exams that
-- were never held (phantom subjects such as "BCHES102 sem 2" or "1BCHES102 sem 2").
-- Remove those rows; the real JUL-2026 first-year papers stay under 1B* / semester 1.

delete from paper_corpus
where exam = 'JUL-2026'
  and semester = 2
  and code ~ '^1?B[A-Z]{2,6}[12][0-9]{2}[A-Z]?$';
