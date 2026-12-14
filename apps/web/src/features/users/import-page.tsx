import { type ImportReport } from "@umd/schemas";
import { ArrowLeft, Upload } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox, Label, Textarea } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { toast } from "@/components/ui/toast";
import { useImport } from "./use-users";

const SAMPLE =
  "email,name,role\nada@example.com,Ada Lovelace,manager\nalan@example.com,Alan Turing,\n";

/** Upload or paste a CSV, check every row, then write it in one go. */
export function ImportPage() {
  const navigate = useNavigate();
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [sendInvitations, setSendInvitations] = useState(true);
  const [report, setReport] = useState<ImportReport | null>(null);
  const run = useImport();

  const check = () =>
    run.mutate(
      { csv, sendInvitations, commit: false },
      { onSuccess: setReport, onError: () => setReport(null) },
    );
  const commit = () =>
    run.mutate(
      { csv, sendInvitations, commit: true },
      {
        onSuccess: (result) => {
          setReport(result);
          if (result.committed) {
            toast(`${result.created} users imported.`);
            void navigate("/users?status=invited");
          }
        },
      },
    );
  const errors = report?.rows.filter((row) => row.errors.length > 0) ?? [];

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <Button variant="ghost" asChild className="self-start">
        <Link to="/users">
          <ArrowLeft aria-hidden /> Users
        </Link>
      </Button>
      <PageHeader
        title="Import users"
        description="A CSV with the columns email, name and role (role may be empty: Viewer). Nothing is saved until every row is valid."
      />
      <Card>
        <CardHeader>
          <CardTitle>1. The file</CardTitle>
          <CardDescription>
            Choose a .csv file or paste its text. At most 5000 rows.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" asChild>
              <label htmlFor="csv-file" className="cursor-pointer">
                <Upload aria-hidden /> Choose a file
              </label>
            </Button>
            <input
              id="csv-file"
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                setFileName(file.name);
                setCsv(await file.text());
                setReport(null);
              }}
            />
            {fileName && <span className="text-sm text-muted-foreground">{fileName}</span>}
            <Button
              variant="link"
              className="text-primary"
              onClick={() => (setCsv(SAMPLE), setReport(null))}
            >
              Use an example
            </Button>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="csv-text">CSV text</Label>
            <Textarea
              id="csv-text"
              rows={8}
              value={csv}
              onChange={(event) => (setCsv(event.target.value), setReport(null))}
              placeholder={SAMPLE}
              spellCheck={false}
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={sendInvitations}
              onChange={(event) => setSendInvitations(event.target.checked)}
            />
            E-mail an invitation to every imported user
          </label>
          <div>
            <Button onClick={check} disabled={!csv.trim() || run.isPending}>
              Check the rows
            </Button>
          </div>
          {run.error && <Alert tone="error">{run.error.message}</Alert>}
        </CardContent>
      </Card>

      {report && (
        <Card>
          <CardHeader>
            <CardTitle>2. The report</CardTitle>
            <CardDescription>
              {report.valid} of {report.total} rows are valid.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {errors.length === 0 ? (
              <Alert tone="success">Every row is valid. Import them now?</Alert>
            ) : (
              <Alert tone="error">
                {errors.length} row{errors.length === 1 ? " has" : "s have"} errors. Fix the file
                and check it again; nothing was saved.
              </Alert>
            )}
            <div className="max-h-96 overflow-auto rounded-md border">
              <table className="w-full text-sm">
                <caption className="sr-only">Rows of the file and their errors</caption>
                <thead className="sticky top-0 bg-muted text-left">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Line
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      E-mail
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Result
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {report.rows.map((row) => (
                    <tr key={row.line} className="border-t align-top">
                      <td className="px-3 py-2 tabular-nums">{row.line}</td>
                      <td className="px-3 py-2">{row.email || "—"}</td>
                      <td className="px-3 py-2">
                        {row.errors.length === 0 ? (
                          <Badge tone="success">OK</Badge>
                        ) : (
                          <ul className="list-disc pl-4 text-destructive">
                            {row.errors.map((error) => (
                              <li key={error}>{error}</li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <Button onClick={commit} disabled={errors.length > 0 || run.isPending}>
                Import {report.valid} users
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
