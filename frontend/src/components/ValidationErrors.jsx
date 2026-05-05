import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';

export function ValidationErrors({ errors, onDismiss }) {
  if (!errors?.length) return null;
  return (
    <Card className="mx-6 mt-4 border-destructive/50 bg-destructive/5">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-destructive text-base">Validation errors</CardTitle>
          {onDismiss && (
            <button type="button" onClick={onDismiss} className="text-sm text-muted-foreground hover:text-foreground">
              Dismiss
            </button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        <ul className="list-disc list-inside space-y-1 text-sm text-muted-foreground">
          {errors.map((e, i) => (
            <li key={i}>
              <span className="font-mono text-foreground">{e.path}</span>: {e.message}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
