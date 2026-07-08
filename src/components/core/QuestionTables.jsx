import "../../styles/core/QuestionTables.scss";

export default function QuestionTables({ tables = [], size = "sm" }) {
  if (!tables.length) return null;

  return (
    <div className={`question-tables question-tables--${size}`}>
      {tables.map((table, tableIndex) => (
        <figure key={table.label ?? tableIndex} className="question-table-block">
          {table.label && <figcaption className="question-table-block__label">{table.label}</figcaption>}
          <div className="question-table-block__scroll">
            <table className="question-table">
              <thead>
                <tr>
                  {table.headers.map((header, headerIndex) => (
                    <th key={`${header}-${headerIndex}`} scope="col">
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {row.map((cell, cellIndex) => (
                      <td key={cellIndex}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </figure>
      ))}
    </div>
  );
}
