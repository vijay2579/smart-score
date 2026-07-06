import { subjectDisplayLines } from "../../utils/subjectDisplay";
import "../../styles/component/SubjectLines.scss";

export default function SubjectLines({ subject, codeClassName = "", nameClassName = "" }) {
  const { primary, secondary } = subjectDisplayLines(subject);

  return (
    <span className="subject-lines">
      <span className={`subject-lines__code ${codeClassName}`.trim()}>{primary}</span>
      {secondary && (
        <span className={`subject-lines__name ${nameClassName}`.trim()}>{secondary}</span>
      )}
    </span>
  );
}
