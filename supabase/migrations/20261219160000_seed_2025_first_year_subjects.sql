-- Seed VTU 2025-scheme first-year (1B...) subjects from the official vtu.ac.in syllabus
-- (Scheme & Syllabus 2025, 1st & 2nd semester). Only adds codes that are missing.
create temporary table _fy25(code text, sem smallint, name text);
insert into _fy25 values
  ('1BAIA103', 1, 'Introduction to AI and Applications'),
  ('1BBEE105', 1, 'Basics of Electrical Engineering'),
  ('1BBEEL105', 1, 'Basic Electrical Engineering'),
  ('1BBEEL107', 1, 'Basic Electrical Lab'),
  ('1BCED103', 1, 'Basic Civil Engineering'),
  ('1BCEDC103', 1, 'Computer-Aided Engineering Drawing for CV'),
  ('1BCEDE103', 1, 'Computer-Aided Engineering Drawing for EEE'),
  ('1BCEDEC103', 1, 'Computer-Aided Engineering Drawing for ECE'),
  ('1BCEDM103', 1, 'Computer-Aided Engineering Drawing for ME'),
  ('1BCEDS103', 1, 'Computer-Aided Engineering Drawing for DS'),
  ('1BCHEC102', 1, 'Applied Chemistry for Sustainable Structures and Material Design'),
  ('1BCHEE102', 1, 'Applied Chemistry for Emerging Electronics and Futuristic Devices'),
  ('1BCHEM102', 1, 'Applied Chemistry for Advanced Metal Protection and Sustainable Energy Systems'),
  ('1BCHES102', 1, 'Applied Chemistry for Smart Systems'),
  ('1BCIV105', 1, 'Engineering Mechanics'),
  ('1BCTO105', 1, 'Physics for Civil and Town Planning'),
  ('1BCTP107', 1, 'Planning Communication'),
  ('1BEAE105', 1, 'Elements of Aeronautical Engineering'),
  ('1BEAEL107', 1, 'Elements of Aeronautics Lab'),
  ('1BEBT105', 1, 'Elements of Biotechnology and Biomimetics'),
  ('1BEBTL107', 1, 'Elements of Biotechnology Lab'),
  ('1BECE105', 1, 'Fundamentals of Electronics & Communication'),
  ('1BECEL107', 1, 'Fundamentals of Electronics and Communication Engineering Lab'),
  ('1BECHE105', 1, 'Elements of Chemical Engineering'),
  ('1BECHEL107', 1, 'Elements of Chemical Engineering Laboratory'),
  ('1BEIT105', 1, 'Programming in C'),
  ('1BEME105', 1, 'Elements of Mechanical Engineering'),
  ('1BEMEL105', 1, 'Elements of Mechanical Engineering Lab'),
  ('1BENG106', 1, 'Communication Skills'),
  ('1BENGL106', 1, 'Communication Skills'),
  ('1BESC104A', 1, 'Building Sciences & Mechanics'),
  ('1BESC104B', 1, 'Introduction to Electrical Engineering'),
  ('1BESC104C', 1, 'Introduction to Electronics & Communication'),
  ('1BESC104D', 1, 'Introduction to Mechanical Engineering'),
  ('1BESC104E', 1, 'Essentials of Information Technology'),
  ('1BESC204A', 2, 'Building Sciences & Mechanics'),
  ('1BESC204B', 2, 'Introduction to Electrical Engineering'),
  ('1BESC204C', 2, 'Introduction to Electronics & Communication'),
  ('1BESC204D', 2, 'Introduction to Mechanical Engineering'),
  ('1BESC204E', 2, 'Essentials of Information Technology'),
  ('1BETX105', 1, 'Technology of Textiles'),
  ('1BETXL107', 1, 'Technology of Textile Lab'),
  ('1BICO107', 1, 'Indian Constitution and Engineering Ethics'),
  ('1BIDTL158', 1, 'Innovation and Design Thinking Lab'),
  ('1BKBK109', 1, 'Usage Kannada'),
  ('1BKSK109', 1, 'Balake Kannada / Samskrutika Kannada'),
  ('1BMATC101', 1, 'Differential Calculus and Linear Algebra: CV'),
  ('1BMATC201', 2, 'Differential Calculus and Numerical Methods'),
  ('1BMATE101', 1, 'Differential Calculus and Linear Algebra'),
  ('1BMATE201', 2, 'Calculus, Laplace Transforms and Numerical Techniques'),
  ('1BMATM101', 1, 'Differential Calculus and Linear Algebra: ME'),
  ('1BMATM201', 2, 'Multivariable Calculus and Numerical Methods'),
  ('1BMATS101', 1, 'Calculus and Linear Algebra'),
  ('1BMATS201', 2, 'Numerical Methods'),
  ('1BMEML107', 1, 'MECHANICS AND MATERIALS LABORATORY'),
  ('1BPHEC102', 1, 'QUANTUM PHYSICS AND ELECTRONIC SENSORS'),
  ('1BPHEE102', 1, 'ELECTRICAL ENGINEERING MATERIALS'),
  ('1BPHYC102', 1, 'PHYSICS FOR SUSTAINABLE STRUCTURAL SYSTEMS'),
  ('1BPHYM102', 1, 'PHYSICS OF MATERIALS'),
  ('1BPHYS102', 1, 'Quantum Physics and Applications (CSE stream)'),
  ('1BPLC105B', 1, 'PYTHON PROGRAMMING'),
  ('1BPLC105E', 1, 'Basic Programming Language Concepts'),
  ('1BPLC205E', 2, 'INTRODUCTION TO C PROGRAMMING'),
  ('1BPOPL107', 1, 'C Programming Lab'),
  ('1BPRJ258', 2, 'Interdisciplinary Project Work'),
  ('1BSKS106', 1, 'Soft Skills'),
  ('1BSSA105', 1, 'Principles of Soil Science and Agronomy'),
  ('1BSSAL107', 1, 'Soil Science and Agronomy Field Lab');
with b as (
  select s.university_id, s.program_id, s.branch_id
  from subject s join branch br on br.id = s.branch_id
  where br.code = 'COMMON' limit 1
)
insert into subject (university_id, program_id, branch_id, canonical_name, full_name)
select b.university_id, b.program_id, b.branch_id, 'BE-COMMON-SEM' || f.sem || '-' || f.code, left(f.name, 255)
from _fy25 f cross join b
where not exists (select 1 from subject_alias a where a.scheme_id = '2355b974-8433-4d83-b06d-e353deae98c4' and a.code = f.code)
  and not exists (select 1 from subject s where s.branch_id = b.branch_id and s.canonical_name = 'BE-COMMON-SEM' || f.sem || '-' || f.code);
insert into subject_alias (subject_id, scheme_id, full_name, semester, code)
select s.id, '2355b974-8433-4d83-b06d-e353deae98c4', s.full_name, f.sem, f.code
from _fy25 f
join subject s on s.branch_id = (select id from branch where code='COMMON' limit 1)
  and s.canonical_name = 'BE-COMMON-SEM' || f.sem || '-' || f.code
where not exists (select 1 from subject_alias a where a.scheme_id = '2355b974-8433-4d83-b06d-e353deae98c4' and a.code = f.code);
drop table _fy25;
