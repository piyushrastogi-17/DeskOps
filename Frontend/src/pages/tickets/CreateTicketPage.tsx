import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { z } from "zod";

import { Button } from "../../components/ui/Button";
import { buttonClass } from "../../components/ui/button-class";
import { Field } from "../../components/ui/Field";
import { useAuth } from "../../context/auth";
import { priorityLabels } from "../../features/tickets/labels";
import { ApiError } from "../../services/api";
import { createTicket, TICKET_PRIORITIES } from "../../services/ticket.api";

// Same limits as the API.
const createTicketSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Title must contain at least 3 characters.")
    .max(150, "Title cannot exceed 150 characters."),
  description: z
    .string()
    .trim()
    .min(1, "Description is required.")
    .max(5000, "Description cannot exceed 5000 characters."),
  priority: z.enum(TICKET_PRIORITIES),
});

type CreateTicketForm = z.infer<typeof createTicketSchema>;

export function CreateTicketPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CreateTicketForm>({
    resolver: zodResolver(createTicketSchema),
    defaultValues: { title: "", description: "", priority: "MEDIUM" },
  });

  const create = useMutation({
    mutationFn: createTicket,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["tickets"] });
      navigate("/tickets", { state: { created: true } });
    },
  });

  if (user?.role === "TECHNICIAN") return <Navigate to="/tickets" replace />;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <Link to="/tickets" className="self-start text-sm font-semibold text-primary-600">
        ← Back to tickets
      </Link>

      <form
        onSubmit={handleSubmit((values) => create.mutate(values))}
        noValidate
        className="flex flex-col gap-5 rounded-xl bg-surface p-6 shadow-sm"
      >
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">New ticket</h1>

        <Field id="title" label="Title" error={errors.title?.message}>
          {(control) => <input {...control} {...register("title")} />}
        </Field>

        <Field id="description" label="Description" error={errors.description?.message}>
          {(control) => <textarea {...control} {...register("description")} rows={6} />}
        </Field>

        <Field id="priority" label="Priority" error={errors.priority?.message}>
          {(control) => (
            <select {...control} {...register("priority")}>
              {TICKET_PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {priorityLabels[priority]}
                </option>
              ))}
            </select>
          )}
        </Field>

        {create.isError && (
          <p role="alert" className="text-danger">
            {create.error instanceof ApiError && create.error.status < 500
              ? create.error.message
              : "We could not create the ticket. Please try again."}
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-3">
          <Link to="/tickets" className={buttonClass("secondary")}>
            Cancel
          </Link>
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? "Creating..." : "Create ticket"}
          </Button>
        </div>
      </form>
    </div>
  );
}
