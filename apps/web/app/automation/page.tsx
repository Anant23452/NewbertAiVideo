import { TopBar } from "../../components/landing";
import { Automation } from "../../components/automation";
export default function Page() {
  return (
    <div className="campaign-page">
      <TopBar />
      <main className="limit">
        <Automation />
      </main>
    </div>
  );
}
