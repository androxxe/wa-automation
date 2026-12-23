import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export interface ConfirmOptions {
  title: string
  description?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  destructive?: boolean
}

export interface PromptOptions {
  title: string
  description?: ReactNode
  defaultValue?: string
  placeholder?: string
  confirmLabel?: string
  cancelLabel?: string
  validate?: (value: string) => string | null
}

interface DialogContextValue {
  confirm: (options: ConfirmOptions) => Promise<boolean>
  prompt: (options: PromptOptions) => Promise<string | null>
}

const DialogContext = createContext<DialogContextValue | null>(null)

export function DialogProvider({ children }: { children: ReactNode }) {
  const [confirmState, setConfirmState] = useState<ConfirmOptions | null>(null)
  const confirmResolver = useRef<((value: boolean) => void) | null>(null)

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      confirmResolver.current = resolve
      setConfirmState(options)
    })
  }, [])

  const finishConfirm = useCallback((value: boolean) => {
    const resolve = confirmResolver.current
    confirmResolver.current = null
    setConfirmState(null)
    resolve?.(value)
  }, [])

  const [promptState, setPromptState] = useState<PromptOptions | null>(null)
  const [promptValue, setPromptValue] = useState('')
  const [promptError, setPromptError] = useState<string | null>(null)
  const promptResolver = useRef<((value: string | null) => void) | null>(null)

  const prompt = useCallback((options: PromptOptions) => {
    return new Promise<string | null>((resolve) => {
      promptResolver.current = resolve
      setPromptValue(options.defaultValue ?? '')
      setPromptError(null)
      setPromptState(options)
    })
  }, [])

  const finishPrompt = useCallback((value: string | null) => {
    const resolve = promptResolver.current
    promptResolver.current = null
    setPromptState(null)
    setPromptError(null)
    resolve?.(value)
  }, [])

  function submitPrompt(e: FormEvent) {
    e.preventDefault()
    if (!promptState) return
    const error = promptState.validate?.(promptValue) ?? null
    if (error) {
      setPromptError(error)
      return
    }
    finishPrompt(promptValue)
  }

  return (
    <DialogContext.Provider value={{ confirm, prompt }}>
      {children}

      <AlertDialog
        open={confirmState !== null}
        onOpenChange={(open) => {
          if (!open) finishConfirm(false)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmState?.title}</AlertDialogTitle>
            {confirmState?.description && (
              <AlertDialogDescription>{confirmState.description}</AlertDialogDescription>
            )}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{confirmState?.cancelLabel ?? 'Cancel'}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => finishConfirm(true)}
              className={
                confirmState?.destructive
                  ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90'
                  : undefined
              }
            >
              {confirmState?.confirmLabel ?? 'Continue'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog
        open={promptState !== null}
        onOpenChange={(open) => {
          if (!open) finishPrompt(null)
        }}
      >
        <DialogContent>
          <form onSubmit={submitPrompt} className="space-y-4">
            <DialogHeader>
              <DialogTitle>{promptState?.title}</DialogTitle>
              {promptState?.description && (
                <DialogDescription>{promptState.description}</DialogDescription>
              )}
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="dialog-prompt-input">Value</Label>
              <Input
                id="dialog-prompt-input"
                value={promptValue}
                onChange={(e) => {
                  setPromptValue(e.target.value)
                  if (promptError) setPromptError(null)
                }}
                placeholder={promptState?.placeholder}
                autoFocus
              />
              {promptError && <p className="text-xs text-destructive">{promptError}</p>}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => finishPrompt(null)}>
                {promptState?.cancelLabel ?? 'Cancel'}
              </Button>
              <Button type="submit">{promptState?.confirmLabel ?? 'Continue'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </DialogContext.Provider>
  )
}

export function useConfirm(): DialogContextValue['confirm'] {
  const ctx = useContext(DialogContext)
  if (!ctx) throw new Error('useConfirm must be used inside DialogProvider')
  return ctx.confirm
}

export function usePrompt(): DialogContextValue['prompt'] {
  const ctx = useContext(DialogContext)
  if (!ctx) throw new Error('usePrompt must be used inside DialogProvider')
  return ctx.prompt
}
