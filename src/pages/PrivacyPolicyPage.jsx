import LegalPage from "../components/legal/LegalPage";
import { PRIVACY_POLICY } from "../data/legalContent";

export default function PrivacyPolicyPage() {
  return <LegalPage content={PRIVACY_POLICY} />;
}
