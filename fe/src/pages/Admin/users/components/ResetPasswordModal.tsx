import { useEffect, useState } from "react";
import { Check, Copy, Eye, EyeOff, KeyRound, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { useResetUserPasswordMutation } from "~/stores/apis/admin";
import {
  generateTemporaryPassword,
  validateAdminNewPassword,
} from "../lib/password-utils";

interface ResetPasswordModalProps {
  open: boolean;
  userId: number;
  userName: string;
  hasPassword?: boolean | null;
  onClose: () => void;
}

export function ResetPasswordModal({
  open,
  userId,
  userName,
  hasPassword,
  onClose,
}: ResetPasswordModalProps) {
  const { t } = useTranslation();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetPassword, { isLoading }] = useResetUserPasswordMutation();

  useEffect(() => {
    if (!open) {
      setNewPassword("");
      setConfirmPassword("");
      setShowPassword(false);
      setShowConfirm(false);
      setCopied(false);
      setError(null);
    }
  }, [open]);

  const handleClose = () => {
    if (isLoading) return;
    onClose();
  };

  const handleGenerate = () => {
    const generated = generateTemporaryPassword();
    setNewPassword(generated);
    setConfirmPassword(generated);
    setShowPassword(true);
    setShowConfirm(true);
    setCopied(false);
    setError(null);
  };

  const handleCopy = async () => {
    if (!newPassword) return;
    try {
      await navigator.clipboard.writeText(newPassword);
      setCopied(true);
      toast.success(t("admin.users.detail.passwordCopied"));
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t("admin.users.detail.copyPasswordFailed"));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateAdminNewPassword(newPassword, confirmPassword);
    if (validationError) {
      const errorKeyMap = {
        required: "admin.users.detail.passwordRequired",
        tooShort: "admin.users.detail.passwordMin",
        tooLong: "admin.users.detail.passwordMax",
        mismatch: "admin.users.detail.passwordMismatch",
      } as const;
      setError(t(errorKeyMap[validationError]));
      return;
    }

    setError(null);
    try {
      await resetPassword({ id: userId, newPassword }).unwrap();
      toast.success(t("admin.users.detail.resetPasswordSuccess"));
      onClose();
    } catch (err: unknown) {
      const msg = (err as { data?: { message?: string } })?.data?.message;
      const resolved = msg || t("admin.users.detail.resetPasswordFailed");
      setError(resolved);
      toast.error(resolved);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && handleClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <KeyRound size={18} className="text-muted-foreground" />
            {t("admin.users.detail.resetPasswordTitle")}
          </DialogTitle>
          <DialogDescription>
            {t("admin.users.detail.resetPasswordDesc", {
              name: userName,
              state:
                hasPassword === false
                  ? t("admin.users.detail.passwordNotSet").toLowerCase()
                  : t("admin.users.detail.passwordSet").toLowerCase(),
            })}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={handleGenerate}
              disabled={isLoading}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {t("admin.users.detail.generatePassword")}
            </Button>
            {newPassword && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="gap-1.5 text-muted-foreground"
                onClick={() => void handleCopy()}
                disabled={isLoading}
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {t("admin.users.detail.copyPassword")}
              </Button>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground">
              {t("admin.users.detail.newPasswordLabel")}
            </label>
            <div className="relative">
              <Input
                type={showPassword ? "text" : "password"}
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder={t("admin.users.detail.newPasswordPlaceholder")}
                autoComplete="new-password"
                className="pr-9"
                disabled={isLoading}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label={t(
                  showPassword
                    ? "admin.users.detail.hidePassword"
                    : "admin.users.detail.showPassword",
                )}
                tabIndex={-1}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground">
              {t("admin.users.detail.confirmPasswordLabel")}
            </label>
            <div className="relative">
              <Input
                type={showConfirm ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder={t("admin.users.detail.confirmPasswordPlaceholder")}
                autoComplete="new-password"
                className="pr-9"
                disabled={isLoading}
              />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label={t(
                  showConfirm
                    ? "admin.users.detail.hidePassword"
                    : "admin.users.detail.showPassword",
                )}
                tabIndex={-1}
              >
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && <p className="text-xs text-destructive">{error}</p>}

          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" onClick={handleClose} disabled={isLoading}>
              {t("button.cancel")}
            </Button>
            <Button type="submit" disabled={isLoading} className="gap-2">
              {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
              {isLoading ? t("admin.users.detail.savingPassword") : t("admin.users.detail.savePassword")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
