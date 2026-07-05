/**
 * Canonical dashboard sample — Database Management System report (80 questions).
 * Same preview for every user; mirrors a real Units & Modules analytics run.
 */

function q(id, marks, topic, preview, occurrence = 1, type = "theory") {
  return {
    id,
    marks,
    topic_name: topic,
    question_text: preview,
    occurrence_count: occurrence,
    question_type: type,
    difficulty: marks >= 10 ? "hard" : marks >= 8 ? "medium" : "easy",
  };
}

function tierItem(marks, topic, preview, occurrence, type, reason) {
  return { marks, topic, preview, occurrence, type, reason };
}

const HIGH = [
  tierItem(8, "Normalization", "What is the need for normalization? Explain 1NF, 2NF and 3NF with examples.", 4, "theory", "Core normalization concept (1NF, 2NF, 3NF), high marks (8), and high occurrence (4 repeats)."),
  tierItem(12, "Transaction Processing", "Why concurrency control is needed? Demonstrate with an example.", 3, "theory", "Critical concurrency control concept, very high marks (12), and high occurrence (3 repeats)."),
  tierItem(10, "Normalization", "Discuss the Informal guidelines to determine the quality of relations schema design with a suitable example.", 3, "theory", "Core normalization topic (informal design guidelines), high marks (10), and high occurrence (3 repeats)."),
  tierItem(10, "Transaction Management", "Discuss Two-Phase Locking Technique for concurrency control.", 3, "theory", "Core concurrency control technique (Two-Phase Locking), high marks (10), and high occurrence (3 repeats)."),
  tierItem(8, "SQL", "How are assertions and triggers defined in SQL? Explain with examples.", 3, "theory", "Important SQL feature (assertions and triggers), good marks (8), and high occurrence (3 repeats)."),
  tierItem(8, "Transaction Processing", "Discuss the ACID properties of database transaction.", 3, "theory", "Fundamental transaction concept (ACID properties), good marks (8), and high occurrence (3 repeats)."),
  tierItem(10, "Transaction Management", "Explain binary locks and shared lock with algorithm.", 2, "theory", "Important concurrency control mechanism (binary and shared locks), high marks (10), and repeated (2 occurrences)."),
  tierItem(10, "SQL", "Write the following queries in SQL: — Find all loan numbers for loans made at cantonment branch with loan amounts greater than 20000.", 1, "numerical", "Heavy 10-mark question — strong ROI if it appears."),
  tierItem(10, "SQL", "Illustrate the following with suitable examples: (i) Datatypes in SQL (ii) Substring Pattern Matching in SQL.", 1, "theory", "Heavy 10-mark question — strong ROI if it appears."),
  tierItem(10, "SQL", "Write the following queries in SQL. No duplicates should be printed in any of the answers. — Find the names of all Juniors (level = JR) who…", 1, "numerical", "Heavy 10-mark question — strong ROI if it appears."),
  tierItem(6, "Normalization", "Consider two set of functional dependencies F = {A -> C, AC -> D, E -> AD, E -> H} and G = {A -> CD, E -> AH}. Are they equivalent?", 2, "numerical", "Numerical problem on functional dependencies, good marks (6), and repeated (2 occurrences), essential for normalization."),
  tierItem(6, "Normalization", "Discuss the Insertion, Deletion and Modification anomalies. Illustrate, why they are considered bad, with an example.", 2, "theory", "Fundamental reason for normalization (anomalies), good marks (6), and repeated (2 occurrences)."),
  tierItem(10, "Normalization", "What is functional dependency? Write an algorithm to find minimal cover M for set of functional dependencies. Construct minimal cover M for…", 1, "numerical", "Heavy 10-mark question — strong ROI if it appears."),
  tierItem(10, "Normalization", "Consider the schema R = ABCD, subjected to FDs F = {A -> B, B -> C}, and the non-binary partition D1 = {ACD, AB, BC}. State whether D1 is a…", 1, "numerical", "Heavy 10-mark question — strong ROI if it appears."),
  tierItem(10, "Transaction Management", "Write SQL queries for the following: — Write create table statement for reserves.", 1, "numerical", "Heavy 10-mark question — strong ROI if it appears."),
  tierItem(10, "Transaction Management", "Why concurrency control and recovery are needed in DBMS? Demonstrate with suitable examples types of problems that may occur when two simpl…", 1, "theory", "Heavy 10-mark question — strong ROI if it appears."),
  tierItem(8, "SQL", "Write queries in SQL — Find the ages of sailors whose name begins and ends with A and has atleast three characters.", 1, "numerical", "Top-weight topic + strong exam signal — do this first."),
  tierItem(8, "SQL", "Write queries in SQL — Find the names of sailors who have reserved at least one boat.", 1, "numerical", "Another practical SQL query writing question, good marks (8), essential for scoring in SQL section."),
  tierItem(8, "Normalization", "Define Normal Form. Explain 1NF, 2NF and 3NF with suitable examples for each.", 1, "theory", "Core normalization concept (1NF, 2NF, 3NF definitions), good marks (8), similar to Q1."),
  tierItem(10, "ER to Relational Mapping", "Explain the ER to relational mapping algorithm with suitable example for each step.", 1, "theory", "Core database design topic (ER to relational mapping algorithm), high marks (10)."),
  tierItem(6, "SQL", "Retrieve the names of all students enrolled for the course ‘CS_54’", 1, "numerical", "Practical SQL query writing, good marks (6), essential for scoring in SQL section."),
  tierItem(6, "Normalization", "A relation R satisfies the following : FDS : A -> C, AC -> D, E -> AD, E -> H. Find the cover for this set of FDs.", 1, "numerical", "Numerical problem on functional dependencies (closure), good marks (6), essential for normalization."),
  tierItem(6, "Normalization", "Consider the universal relation : R = {A, B, C, D, E, F, G, H, I, J} and the set of functional dependencies. F = {AB -> C, A -> DE, B -> F,…", 1, "numerical", "Numerical problem on functional dependencies, good marks (6), essential for normalization."),
  tierItem(6, "Transaction Management", "Explain ACID property of transaction and system log.", 1, "theory", "Core transaction concept (ACID property and system log), good marks (6), similar to Q6."),
];

const MEDIUM = [
  tierItem(8, "Database Concepts", "Describe the characteristics of database approach.", 3, "theory", "General database concept, good marks (8), and good occurrence (3 repeats), but less specific to core syllabus topics."),
  tierItem(8, "Database Design", "Discuss the informal design guidelines for relation schema design.", 2, "theory", "Similar to high-priority guidelines, covers informal design guidelines, good marks (8), but lower occurrence (2 repeats)."),
  tierItem(5, "Normalization", "Explain Armstrong inference rules.", 2, "theory", "Important for normalization numericals (Armstrong inference rules), but lower marks (5) and moderate occurrence (2 repeats)."),
  tierItem(5, "Transaction Management", "With a neat diagram, explain transition diagram of a transaction.", 2, "diagram", "Visual representation of transaction states, lower marks (5) and moderate occurrence (2 repeats)."),
  tierItem(8, "Normalization", "Which normal form is based on 6 transitive functional dependencies and full functional dependency? Explain the same with example.", 1, "theory", "Specific normal form based on dependencies, good marks (8), but single occurrence."),
  tierItem(8, "Normalization", "What is functional dependency? Explain the inference rules for functional dependency with proof.", 1, "theory", "Worth practising once you finish must-do repeats and heavy topics."),
  tierItem(5, "Transaction Processing", "Explain Transaction support in SQL.", 2, "theory", "Connects transactions and SQL, but lower marks (5) and moderate occurrence (2 repeats)."),
  tierItem(10, "Database Management Systems", "Define database. Elaborate component modules of DBMS and their interactions.", 1, "definition", "Worth practising once you finish must-do repeats and heavy topics."),
  tierItem(8, "Transaction Management", "What are the anomalies occur due to interleave execution? Explain them with example.", 1, "theory", "Important for understanding concurrency (anomalies due to interleaved execution), good marks (8)."),
  tierItem(8, "Transaction Management", "Explain ARIES recovery algorithm with example.", 1, "theory", "Specific recovery algorithm (ARIES), good marks (8), but single occurrence."),
  tierItem(8, "Transaction Processing", "Determine whether each schedule is serializable or not? If serializable, write down the equivalent serial schedule (S).", 1, "numerical", "Worth practising once you finish must-do repeats and heavy topics."),
  tierItem(8, "Transaction Processing", "What is Schedule? Explain Conflict and view Serializability schedule with example.", 1, "theory", "Worth practising once you finish must-do repeats and heavy topics."),
  tierItem(6, "SQL", "Define Database stored procedure. Explain creating and calling stored procedure with example.", 1, "theory", "Important SQL feature (stored procedures), good marks (6), but single occurrence."),
  tierItem(6, "SQL", "Explain stored procedures in SQL with an example.", 1, "theory", "Important SQL feature (stored procedures), good marks (6), similar to prior SQL question."),
  tierItem(6, "SQL", "How to create views in SQL? Explain with an example.", 1, "theory", "Important SQL feature (views), good marks (6), but single occurrence."),
  tierItem(6, "SQL", "Discuss all the forms of ALTER Commands with example.", 1, "theory", "Worth practising once you finish must-do repeats and heavy topics."),
  tierItem(6, "SQL", "How is view created and dropped? What problems are associated with updating view?", 1, "theory", "Worth practising once you finish must-do repeats and heavy topics."),
  tierItem(6, "SQL", "Write the syntax for INSERT, UPDATE and DELETE statements in SQL and explain with suitable examples.", 1, "theory", "Worth practising once you finish must-do repeats and heavy topics."),
  tierItem(8, "Relational Model", "Discuss the update operations and dealing with constraint violations with suitable examples.", 1, "theory", "Worth practising once you finish must-do repeats and heavy topics."),
  tierItem(6, "Normalization", "Write an algorithm to check whether decomposed relations are in 3NF with dependency preservation and non - additive join property. Consider…", 1, "numerical", "Algorithm for 3NF decomposition, good marks (6), but single occurrence."),
  tierItem(6, "Normalization", "Define 4NF. When it is violated? Why is it useful?", 1, "theory", "Worth practising once you finish must-do repeats and heavy topics."),
  tierItem(8, "Database Normalization", "Consider the following Relation R(A, B, C, D, E, F, G, H, I, J) with FDs{A, B -> C, A -> {D, E}, D -> J, B -> {F, G}, F -> {H, I}}. How wou…", 1, "numerical", "Worth practising once you finish must-do repeats and heavy topics."),
  tierItem(8, "Relational Algebra", "Show the result of the following: — T1 ⋈ B=Q T2", 1, "numerical", "Worth practising once you finish must-do repeats and heavy topics."),
  tierItem(6, "Transaction Management", "Explain how shadow paging helps to recover from transaction failure.", 1, "theory", "Specific recovery technique (shadow paging), good marks (6), but single occurrence."),
  tierItem(8, "Integrity Constraints", "What is meant by Integrity Constraint? Explain the importance of referential integrity constraint. How referential integrity constraint is …", 1, "theory", "Important database concept (integrity constraints), good marks (8), but single occurrence."),
  tierItem(4, "SQL", "Write command that is used for table creation. Explain how constraints are specified in SQL during table creation, with suitable example.", 1, "theory", "Basic SQL DDL (table creation, constraints), low marks (4), but essential knowledge."),
  tierItem(4, "SQL", "Explain with examples in SQL: (i) INSERT command (ii) UPDATE command", 1, "theory", "Basic SQL DML commands (INSERT, UPDATE), low marks (4), but essential knowledge."),
  tierItem(6, "Relational Model", "Describe the steps of an algorithm for ER to Rational mapping with example.", 1, "theory", "Important database design step (ER to Relational mapping algorithm), good marks (6), but single occurrence."),
  tierItem(4, "Normalization", "What do you understand by attribute closure? Give an example.", 1, "numerical", "Fundamental concept for functional dependencies (attribute closure), low marks (4), but important for numericals."),
  tierItem(4, "Relational Model", "Explain the terms Super key, Candidate key and Primary key.", 1, "definition", "Fundamental relational concepts (keys), low marks (4), but important for understanding."),
];

const LOW = [
  tierItem(6, "SQL", "What is SQLJ and how is it different from JDBC?", 2, "theory", "Specific technology comparison (SQLJ vs JDBC), lower marks (6), and less core to the syllabus, moderate occurrence (2 repeats)."),
  tierItem(6, "SQL", "What is Dynamic SQL and how is it different from embedded SQL? Explain.", 1, "theory", "Specific SQL topic (Dynamic vs embedded SQL), lower marks (6), and single occurrence."),
  tierItem(6, "Transaction Management", "Discuss the UNDO and REDO operations and the recovery techniques that use each.", 1, "theory", "Lower exam pressure — skim if time runs out."),
  tierItem(4, "Database Architecture", "Describe the three schema architecture.", 2, "theory", "General database architecture concept, low marks (4), and less directly related to core syllabus, moderate occurrence (2 repeats)."),
  tierItem(5, "Normalization", "Explain the types of update anomalies in SQL with an example.", 1, "theory", "Lower exam pressure — skim if time runs out."),
  tierItem(6, "Transaction Processing", "Describe the problems that occur when concurrent execution uncontrolled. Give examples.", 1, "theory", "Lower exam pressure — skim if time runs out."),
  tierItem(6, "Transaction Processing", "Briefly explain ARIES recovery process.", 1, "theory", "Lower exam pressure — skim if time runs out."),
  tierItem(4, "SQL", "Describe the six clauses in the syntax of an SQL retrieval query. Show what type of constructs can be specified in each of six clauses. Whi…", 1, "theory", "Lower exam pressure — skim if time runs out."),
  tierItem(4, "SQL", "What do you understand by correlated Nested Queries in SQL? Explain with suitable example.", 1, "theory", "Lower exam pressure — skim if time runs out."),
  tierItem(4, "SQL", "What are the views in SQL? Explain with examples.", 1, "theory", "Lower exam pressure — skim if time runs out."),
  tierItem(5, "Transaction Management", "Determine if the following schedule is serializable and explain your reasoning: i) T1 : R(X)W(X) T2 : R(X)W(X) T1 : COMMIT T2 : COMMIT ii) …", 1, "numerical", "Lower exam pressure — skim if time runs out."),
  tierItem(6, "Relational Model", "Discuss the characteristics of relations that make them different from ordinary table and files.", 1, "theory", "Lower exam pressure — skim if time runs out."),
  tierItem(6, "Database Normalization", "What do you mean by Closure of Attributes? Write an algorithm to find closure of attributes.", 1, "numerical", "Lower exam pressure — skim if time runs out."),
  tierItem(6, "Database Normalization", "Given below are two set of FDs for a relation R(A, B, C, D, E). Are they equivalent? i) A -> B, AB -> C, D -> AC, D -> E ii) A -> BC, D -> …", 1, "numerical", "Lower exam pressure — skim if time runs out."),
  tierItem(6, "Database Normalization", "What do you mean by Multivalued Dependency? Explain the 4NF with example.", 1, "theory", "Lower exam pressure — skim if time runs out."),
  tierItem(6, "Database Normalization", "Define First, Second and Third Normal forms by taking an example.", 1, "theory", "Lower exam pressure — skim if time runs out."),
  tierItem(6, "Database Design", "Explain with the block diagram, the different phases of database design.", 1, "diagram", "Lower exam pressure — skim if time runs out."),
  tierItem(6, "Database Design", "Define 1NF, 2NF, and 3NF with examples.", 1, "theory", "Lower exam pressure — skim if time runs out."),
  tierItem(6, "Relational Algebra", "Show the results of the following operations: — T1 ⋈ P=T2.A T2", 1, "numerical", "Lower exam pressure — skim if time runs out."),
  tierItem(4, "Transaction Management", "Explain the ACID properties of a database transaction.", 1, "theory", "Lower exam pressure — skim if time runs out."),
  tierItem(6, "Database System Concepts and Architecture", "With neat diagram, describe \"Three Schema Architecture\" and \"Data Independence\".", 1, "theory", "Lower exam pressure — skim if time runs out."),
  tierItem(5, "Relational Model", "Explain any two operations that change the state of relation in a database. Provide suitable examples.", 1, "theory", "Lower exam pressure — skim if time runs out."),
  tierItem(5, "Database Fundamentals", "Define the following terms: (i) Database (ii) Schema (iii) Entity (iv) DDL (v) Degree of a relationship", 1, "definition", "Lower exam pressure — skim if time runs out."),
  tierItem(4, "Relational Model", "List and explain the characteristics of Relations.", 1, "theory", "Lower exam pressure — skim if time runs out."),
  tierItem(4, "Relational Model", "Define the following: — Primary key", 1, "definition", "Lower exam pressure — skim if time runs out."),
  tierItem(4, "Database Management Systems", "Define the following terms: i) Data model ii) Schema iii) Insurance iv) Canned transaction", 1, "definition", "Basic definitions, low marks (4), and single occurrence; can be quickly reviewed."),
];

function buildDemoPayload() {
  const questions = [];
  const questionPriorities = [];
  let index = 1;

  for (const tier of [
    { items: HIGH, tier: "high" },
    { items: MEDIUM, tier: "medium" },
    { items: LOW, tier: "low" },
  ]) {
    for (const item of tier.items) {
      const id = `demo-q${index}`;
      questions.push(q(id, item.marks, item.topic, item.preview, item.occurrence, item.type));
      questionPriorities.push({ questionId: id, tier: tier.tier, reason: item.reason });
      index += 1;
    }
  }

  return { questions, questionPriorities };
}

const { questions: DEMO_QUESTIONS, questionPriorities: DEMO_QUESTION_PRIORITIES } = buildDemoPayload();

export { DEMO_QUESTIONS };

export const DEMO_SUBJECT_NAME = "Database Management System";

export const DEMO_SYLLABUS_TEXT = `Transaction Processing:

Introduction to Transaction Processing, Transaction and System concepts, Desirable properties of Transactions, Characterizing schedules based on recoverability, Characterizing schedules based on Serializability, Transaction support in SQL.

Normalization: Database Design Theory – Functional Dependencies, Multivalued Dependencies, Relation schema design guidelines, Normal Forms, Normalization Algorithms, Informal design guidelines for relation schema design, Insertion/Deletion/Modification anomalies, Attribute closure, Minimal cover.

Concurrency Control in Databases – Need for concurrency control, Two-Phase Locking, Binary locks, Shared locks, Conflict and view serializability, Schedules, Anomalies from interleaved execution.

Database Recovery Protocols – ARIES recovery algorithm, Shadow paging, UNDO and REDO operations, System log, Recovery from transaction failure.

SQL – DDL and DML, CREATE/INSERT/UPDATE/DELETE, Views, Triggers, Assertions, Stored procedures, ALTER commands, Nested and correlated queries, Pattern matching, Datatypes, Embedded vs Dynamic SQL.

ER to Relational Mapping algorithm, Relational Algebra (joins), Integrity Constraints and referential integrity, Three Schema Architecture, Data independence, Super key, Candidate key, Primary key.

Database approach characteristics, Component modules of DBMS, Phases of database design, Update operations and constraint violations, 4NF and multivalued dependencies.`;

export const DEMO_QUERY_META = "5 Jul 2026 · 7 days left";

export const DEMO_EXTRACTED_TOPICS = [
  "Transaction Processing",
  "Normalization",
  "Database Design Theory",
  "Normalization Algorithms",
  "Concurrency Control in Databases",
  "Database Recovery Protocols",
];

export const DEMO_EXTRACTED_KEYWORDS = [
  "Transaction concepts",
  "System concepts",
  "Properties of Transactions",
  "Recoverability",
  "Serializability",
  "Transaction support in SQL",
  "Functional Dependencies",
  "Multivalued Dependencies",
  "Relation schema design guidelines",
  "Normal Forms",
];

export const DEMO_AI_REPORT = {
  headline: "Master DBMS: Conquer Normalization, Transactions & SQL for Exam Success!",
  summary:
    "This question set provides a strong foundation for your DBMS exam, heavily focusing on critical topics like Normalization, Transaction Management, and SQL. By mastering these areas, you'll be well-prepared to tackle a significant portion of the paper and secure excellent marks.",
  scoreOutlook: "strong",
  timeCrunchSummary:
    "For a one-day crunch, focus exclusively on high-priority topics and repeated questions; for two days, add medium-priority concepts and practice; with three days, cover all major topics, including recovery algorithms, and dedicate time to comprehensive practice.",
  priorityTopics: [
    {
      topic: "Normalization",
      reason: "Heavy marks and repeats",
      focus: "Master definitions of normal forms (1NF, 2NF, 3NF, BCNF), understand anomalies, and practice functional dependency numericals",
    },
    {
      topic: "Transaction Management & Processing",
      reason: "Core exam weight",
      focus: "Thoroughly understand ACID properties, the need for concurrency control, serializability, and recovery concepts",
    },
    {
      topic: "SQL",
      reason: "Practical scoring section",
      focus: "Practice DDL and DML commands, writing complex queries, views, triggers, and assertions",
    },
    {
      topic: "Concurrency Control Techniques",
      reason: "High-mark theory",
      focus: "Understand the principles of 2PL, binary and shared locks, and schedule serializability",
    },
  ],
  quickWins: [
    "ACID properties — frequently asked and easy to define with examples",
    "1NF, 2NF, 3NF definitions — core normalization marks",
    "Basic SQL CREATE TABLE and INSERT — quick syntax questions",
    "Attribute closure and key definitions — short numerical/definition wins",
  ],
  studyPlan: [
    { step: "1", action: "Morning: Master Normalization — 1NF, 2NF, 3NF, anomalies, and FD numericals" },
    { step: "2", action: "Afternoon: Conquer Transaction Processing — ACID, concurrency control, and 2PL" },
    { step: "3", action: "Evening: Essential SQL — queries, assertions, triggers, and quick revision" },
    { step: "4", action: "Day 2–3: Medium-tier practice, recovery algorithms, and full mock attempts" },
  ],
  examDayStrategy:
    "Start with theory you know cold (ACID, normal forms). Allocate ~1.5 minutes per mark. Show steps for FD and SQL numericals. Attempt every question for partial marks — definitions and diagrams score fast.",
  examTips: [
    "Prioritize Normalization and SQL — highest combined marks in this set",
    "Practice SQL queries on paper before the exam",
    "Use labelled diagrams for concurrency and recovery answers",
    "Cite examples in theory answers — examiners reward concrete illustrations",
  ],
  gaps: [
    "SQLJ vs JDBC and embedded vs dynamic SQL are niche — skim only if time remains",
    "4NF/5NF appear less often than 1NF–3NF in this bank",
    "Three-schema architecture is low ROI compared to normalization and transactions",
  ],
  questionPriorities: DEMO_QUESTION_PRIORITIES,
  studyPlans: {
    oneDay: {
      title: "1-day crunch",
      hours: "6–8 hours",
      summary:
        "This plan focuses on maximizing your score by targeting the most frequently asked and high-mark questions from Normalization, Transaction Management, and core SQL.",
      days: [
        {
          label: "Today",
          title: "Core Concepts & High-Priority Practice",
          hours: "6–8 hours",
          blocks: [
            {
              time: "Morning (3 hours)",
              focus:
                "Master Normalization: Understand 1NF, 2NF, 3NF, anomalies, and practice functional dependency numericals (high-priority normalization questions).",
            },
            {
              time: "Afternoon (3 hours)",
              focus:
                "Conquer Transaction Processing & Concurrency Control: Focus on ACID properties, need for concurrency control, and Two-Phase Locking.",
            },
            {
              time: "Evening (2 hours)",
              focus:
                "Essential SQL & Quick Review: Practice writing SQL queries, assertions, and triggers. Quickly review definitions for quick wins.",
            },
          ],
        },
      ],
    },
    twoDay: {
      title: "2-day plan",
      hours: "12–16 hours",
      summary: "Spread high and medium work across two focused days — normalization and transactions on day one, SQL and practice on day two.",
      days: [
        {
          label: "Day 1",
          title: "Normalization + Transactions",
          hours: "6–8 hours",
          blocks: [
            { time: "Block 1", focus: "All high-tier normalization repeats and FD numericals" },
            { time: "Block 2", focus: "ACID, concurrency control, 2PL, and serializability schedules" },
          ],
        },
        {
          label: "Day 2",
          title: "SQL + Medium tier",
          hours: "6–8 hours",
          blocks: [
            { time: "Block 1", focus: "SQL query writing, views, triggers, stored procedures" },
            { time: "Block 2", focus: "Medium-tier topics and timed mixed practice" },
          ],
        },
      ],
    },
    threeDay: {
      title: "3-day plan",
      hours: "18–24 hours",
      summary: "Full coverage including recovery algorithms, relational algebra, and comprehensive practice across all tiers.",
      days: [
        {
          label: "Day 1",
          title: "High-priority core",
          hours: "6–8 hours",
          blocks: [
            { time: "AM", focus: "Normalization must-dos and anomalies" },
            { time: "PM", focus: "Transactions, ACID, and concurrency control" },
          ],
        },
        {
          label: "Day 2",
          title: "SQL + medium tier",
          hours: "6–8 hours",
          blocks: [
            { time: "AM", focus: "SQL queries and DDL/DML" },
            { time: "PM", focus: "Medium-tier theory and numericals" },
          ],
        },
        {
          label: "Day 3",
          title: "Recovery + review",
          hours: "6–8 hours",
          blocks: [
            { time: "AM", focus: "ARIES, shadow paging, recovery protocols" },
            { time: "PM", focus: "Low-tier skim, mock paper, and quick wins revision" },
          ],
        },
      ],
    },
  },
};

/** Full dashboard preview bundle — import this in DashboardReportPreview. */
export const DASHBOARD_SAMPLE_REPORT = {
  subjectName: DEMO_SUBJECT_NAME,
  syllabusText: DEMO_SYLLABUS_TEXT,
  queryMeta: DEMO_QUERY_META,
  extractedTopics: DEMO_EXTRACTED_TOPICS,
  extractedKeywords: DEMO_EXTRACTED_KEYWORDS,
  questions: DEMO_QUESTIONS,
  aiReport: DEMO_AI_REPORT,
};
