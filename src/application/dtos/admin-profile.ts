import { z } from "zod";

export const changeAdminPasswordInputSchema = z.object({
  currentPassword: z.string().min(1, "Informe a senha atual.").max(1024),
  newPassword: z.string()
    .min(8, "Use ao menos 8 caracteres na nova senha.")
    .max(1024)
    .regex(/\d/, "Inclua pelo menos um número na nova senha.")
    .regex(/\p{L}/u, "Inclua pelo menos uma letra na nova senha.")
    .regex(/[\p{P}\p{S}]/u, "Inclua pelo menos um símbolo na nova senha."),
  confirmNewPassword: z.string().min(1, "Confirme a nova senha.").max(1024),
})
  .refine(({ currentPassword, newPassword }) => currentPassword !== newPassword, {
    path: ["newPassword"],
    message: "A nova senha deve ser diferente da senha atual.",
  })
  .refine(({ newPassword, confirmNewPassword }) => newPassword === confirmNewPassword, {
    path: ["confirmNewPassword"],
    message: "A confirmação deve ser igual à nova senha.",
  });
