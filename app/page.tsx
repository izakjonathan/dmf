import Dashboard from "@/components/Dashboard";
import { deskScript } from "@/lib/desk-request";
import { SchemeRuntime, schemeScript } from "@/components/SchemeSwitch";

export default function Page() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: schemeScript }} />
      <script dangerouslySetInnerHTML={{ __html: deskScript }} />
      <SchemeRuntime />
      <Dashboard />
    </>
  );
}
