import "@fontsource-variable/schibsted-grotesk";
import { SchemeRuntime, schemeScript } from "@/components/SchemeSwitch";

export default function DirectoryLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: schemeScript }} />
      <SchemeRuntime />
      {children}
    </>
  );
}
