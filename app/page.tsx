import Dashboard from "@/components/Dashboard";
import { deskScript, versionScript } from "@/lib/desk-request";
import { GlassRuntime } from "@/components/GlassSwitch";
import { backgroundScript } from "@/lib/background-choice";
import { glassScript } from "@/lib/glass-choice";
import { SchemeRuntime, schemeScript } from "@/components/SchemeSwitch";

export default function Page() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: schemeScript }} />
      <script dangerouslySetInnerHTML={{ __html: glassScript + ";" + backgroundScript }} />
      <script dangerouslySetInnerHTML={{ __html: versionScript + ";" + deskScript }} />
      <SchemeRuntime />
      <GlassRuntime />
      <Dashboard />
    </>
  );
}
