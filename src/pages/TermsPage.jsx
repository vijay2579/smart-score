import LegalPage from "../components/legal/LegalPage";
import { TERMS_OF_SERVICE } from "../data/legalContent";

export default function TermsPage() {
  return <LegalPage content={TERMS_OF_SERVICE} />;
}
