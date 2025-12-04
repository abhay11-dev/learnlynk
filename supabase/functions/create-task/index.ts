import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface CreateTaskRequest {
  application_id: string;
  task_type: "call" | "email" | "review";
  due_at: string;
  title?: string;
  description?: string;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body: CreateTaskRequest = await req.json();

    if (!body.application_id || !body.task_type || !body.due_at) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Missing required fields: application_id, task_type, due_at",
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const validTaskTypes = ["call", "email", "review"];
    if (!validTaskTypes.includes(body.task_type)) {
      return new Response(
        JSON.stringify({
          success: false,
          error: `Invalid task_type. Must be one of: ${validTaskTypes.join(", ")}`,
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const dueDate = new Date(body.due_at);
    const now = new Date();

    if (isNaN(dueDate.getTime())) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Invalid date format for due_at",
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (dueDate <= now) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "due_at must be in the future",
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const { data: application, error: appError } = await supabase
      .from("applications")
      .select("id, tenant_id")
      .eq("id", body.application_id)
      .single();

    if (appError || !application) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Application not found",
        }),
        {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const { data: task, error: insertError } = await supabase
      .from("tasks")
      .insert({
        tenant_id: application.tenant_id,
        related_id: body.application_id,
        type: body.task_type,
        title: body.title || `${body.task_type} task`,
        description: body.description || "",
        due_at: body.due_at,
        status: "pending",
      })
      .select()
      .single();

    if (insertError) {
      console.error("Insert error:", insertError);
      return new Response(
        JSON.stringify({
          success: false,
          error: "Failed to create task",
          details: insertError.message,
        }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const channel = supabase.channel("tasks");
    await channel.send({
      type: "broadcast",
      event: "task.created",
      payload: {
        task_id: task.id,
        application_id: body.application_id,
        task_type: body.task_type,
        due_at: body.due_at,
      },
    });

    return new Response(
      JSON.stringify({
        success: true,
        task_id: task.id,
        task,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    console.error("Unexpected error:", error);
    return new Response(
      JSON.stringify({
        success: false,
        error: "Internal server error",
        details: error.message,
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});