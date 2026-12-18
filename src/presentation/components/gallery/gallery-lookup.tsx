import { Button } from "../ui/button";
import { Card } from "../ui/card";

export function GalleryLookup({ onOpen }: { onOpen: () => void }) {
  return (
    <Card className="flex flex-col items-start gap-3 p-5">
      <h2 className="font-headline text-headline-sm text-on-surface">
        Álbum privado
      </h2>
      <p className="font-body text-body-sm text-on-surface-muted">
        Abra seu álbum com o PIN enviado pelo estúdio.
      </p>
      <Button variant="secondary" className="mt-auto" onClick={onOpen}>
        Acessar com PIN
      </Button>
    </Card>
  );
}
