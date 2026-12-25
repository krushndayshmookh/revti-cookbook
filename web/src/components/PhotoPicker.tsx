import { CameraIcon, ImageIcon, Loader2Icon, Trash2Icon } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { preparePhoto, type PreparedPhoto } from '@/lib/image'

type Props = {
  /** What to show now: a freshly picked photo, the saved one, or nothing. */
  previewUrl: string | null
  onPick: (photo: PreparedPhoto) => void
  onRemove: () => void
}

export function PhotoPicker({ previewUrl, onPick, onRemove }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  async function chosen(file: File | undefined) {
    if (!file) return
    setBusy(true)
    try {
      onPick(await preparePhoto(file))
    } catch {
      toast.error('That picture could not be opened. Please try another photo.')
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex aspect-[4/3] w-full max-w-sm items-center justify-center overflow-hidden rounded-xl border border-dashed border-input bg-card">
        {previewUrl ? (
          <img src={previewUrl} alt="The photo chosen for this recipe" className="size-full object-cover" />
        ) : (
          <div className="flex flex-col items-center gap-2 px-6 text-center text-muted-foreground">
            <ImageIcon aria-hidden className="size-10 text-primary/50" strokeWidth={1.25} />
            <p>No photo yet. A photo makes the recipe easy to find.</p>
          </div>
        )}
      </div>
      {/* The phone's own chooser offers both the camera and the gallery. */}
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        data-testid="photo-input"
        onChange={(e) => chosen(e.target.files?.[0])}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? <Loader2Icon data-icon="inline-start" className="animate-spin" /> : <CameraIcon data-icon="inline-start" />}
          {busy ? 'Preparing the photo' : previewUrl ? 'Change photo' : 'Take or choose a photo'}
        </Button>
        {previewUrl && !busy && (
          <Button type="button" variant="ghost" className="text-muted-foreground" onClick={onRemove}>
            <Trash2Icon data-icon="inline-start" />
            Remove photo
          </Button>
        )}
      </div>
    </div>
  )
}
