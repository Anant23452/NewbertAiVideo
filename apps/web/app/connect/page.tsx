import { TopBar } from "../../components/landing";
import { Connections } from "../../components/connections";

export default function Page() {
  return (
    <div className="connect-page">
      <TopBar />
      <main className="limit">
        <Connections />
      </main>
    </div>
  );
}
