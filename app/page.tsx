import "@fontsource-variable/schibsted-grotesk";
import Dashboard from "@/components/Dashboard";
import { SchemeRuntime, schemeScript } from "@/components/SchemeSwitch";

export default function Page() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: schemeScript }} />
      <SchemeRuntime />
      <Dashboard />
    </>
  );
}
