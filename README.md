# LearnLynk Technical Test

Task management system with database, RLS policies, Edge Function, and Next.js frontend.

## Structure

```
learnlynk-test/
├── sql/
│   ├── 01_schema.sql           # Database schema with tables & constraints
│   └── 02_rls_policies.sql     # RLS policies & supporting tables
│   ├── 01_schema.sql
│   └── 02_rls_policies.sql
│       └── create-task/
│           ├── index.ts         # Edge Function (TypeScript)
│           └── deno.json        # Deno configuration
│           ├── index.ts
│           └── deno.json
│   │   └── dashboard/
│   │       └── today/
│   │           └── page.tsx     # Today's tasks page
│   ├── components/
│   ├── components/TasksTable.tsx
│   │   ├── supabase.ts          # Supabase client
│   │   ├── supabase.ts
│   │   └── hooks/useTodayTasks.ts
│   ├── tsconfig.json
│   └── .env.local               # Environment variables
│   └── stripe-integration.md    # Stripe integration guide
│   └── stripe-integration.md
└── README.md


## Database

Execute in Supabase SQL Editor:

1. `sql/01_schema.sql` - Tables: leads, applications, tasks
2. `sql/02_rls_policies.sql` - RLS policies on leads

Tables:
- **leads** - owner_id, name, email, phone, stage
- **applications** - lead_id (FK), status, program  
- **tasks** - related_id (FK), type, title, due_at, status

Constraints:
- due_at >= created_at
- type IN ('call', 'email', 'review')

RLS:
- Admins see all leads
- Counselors see own leads and team leads

## Edge Function

Deploy: `supabase functions deploy create-task`

POST /create-task:
```json
{
  "application_id": "uuid",
  "task_type": "call|email|review",
  "due_at": "ISO datetime",
  "title": "optional",
  "description": "optional"
}
```

## Frontend

Setup:
```bash
cd frontend
npm install
npm run dev


Environment (.env.local):
```
NEXT_PUBLIC_SUPABASE_URL=your_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_key
```

## Testing

Seed data:

```sql
-- Insert a tenant
INSERT INTO leads (tenant_id, owner_id, name, email, stage)
VALUES (
  gen_random_uuid(),
  auth.uid(),
  'John Doe',
  'john@example.com',
  'interested'
) RETURNING id;

-- Copy the returned lead ID and use it below

-- Insert an application (replace LEAD_ID with the ID from above)
INSERT INTO applications (tenant_id, lead_id, status, program)
VALUES (
  (SELECT tenant_id FROM leads LIMIT 1),
  'LEAD_ID_HERE',
  'pending',
  'Engineering'
) RETURNING id;

-- Copy the returned application ID for the next test
```

#### Step 2: Test Edge Function

Use **Postman** or **curl** to test the function:

```powershell
$headers = @{
  "Content-Type" = "application/json"
}

$body = @{
  application_id = "APPLICATION_ID_FROM_STEP_1"
  task_type = "call"
  due_at = "2025-12-31T14:00:00Z"
  title = "Call the applicant"
  description = "Follow up on application status"
} | ConvertTo-Json

Invoke-WebRequest `
  -Uri "https://[PROJECT_ID].supabase.co/functions/v1/create-task" `
  -Method POST `
  -Headers $headers `
  -Body $body
```

Or use curl:
```bash
curl -X POST "https://[PROJECT_ID].supabase.co/functions/v1/create-task" \
  -H "Content-Type: application/json" \
  -d '{
    "application_id": "APPLICATION_ID",
    "task_type": "call",
    "due_at": "2025-12-31T14:00:00Z",
    "title": "Call the applicant"
  }'
```

Expected response:
```json
{
  "success": true,
  "task_id": "uuid...",
  "task": { ... }
}
```

#### Step 3: View Tasks in Frontend

1. Open http://localhost:3000/dashboard/today
2. You should see the task created in Step 2 displayed in the table
3. Click "Mark Complete" button
4. Task status should update to "completed" in real-time

#### Step 4: Verify Real-time Broadcast

The Edge Function emits a `task.created` event on the `tasks` channel. In the frontend, you can subscribe to it:

```typescript
const channel = supabase.channel('tasks');
channel
  .on('broadcast', { event: 'task.created' }, (payload) => {
    console.log('Task created:', payload);
  })
  .subscribe();
```

---

## API Reference

### Edge Function: POST /create-task

**Request:**
```json
{
  "application_id": "string (UUID)",
  "task_type": "call" | "email" | "review",
  "due_at": "string (ISO 8601 timestamp)",
  "title": "string (optional)",
  "description": "string (optional)"
}
```

**Validation:**
- `application_id` is required and must exist in `applications` table
- `task_type` must be one of: `call`, `email`, `review`
- `due_at` must be a valid ISO 8601 date in the future

**Success Response (200):**
```json
{
  "success": true,
  "task_id": "uuid...",
  "task": { ... }
}
```

**Error Responses:**
- `400` — Missing or invalid fields
- `404` — Application not found
- `500` — Server error

---

## Database Schema Overview

### leads
- `id` (UUID, PK)
- `tenant_id` (UUID)
- `owner_id` (UUID) — Assigned counselor
- `name`, `email`, `phone` (VARCHAR)
- `stage` (VARCHAR) — e.g., 'new', 'interested', 'qualified'
- `created_at`, `updated_at` (TIMESTAMPTZ)

**Indexes:**
- `idx_leads_owner_stage_created` — For filtering by owner + stage
- `idx_leads_tenant` — For multi-tenant queries

### applications
- `id` (UUID, PK)
- `tenant_id` (UUID)
- `lead_id` (UUID, FK → leads)
- `status` (VARCHAR) — e.g., 'pending', 'submitted', 'approved'
- `program` (VARCHAR)
- `created_at`, `updated_at` (TIMESTAMPTZ)

**Constraints:**
- `FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE`

**Indexes:**
- `idx_applications_lead` — For fetching by lead
- `idx_applications_tenant` — For multi-tenant queries

### tasks
- `id` (UUID, PK)
- `tenant_id` (UUID)
- `related_id` (UUID, FK → applications)
- `type` (VARCHAR) — Must be 'call', 'email', or 'review'
- `title`, `description` (VARCHAR, TEXT)
- `status` (VARCHAR) — e.g., 'pending', 'completed'
- `due_at` (TIMESTAMPTZ)
- `created_at`, `updated_at` (TIMESTAMPTZ)

**Constraints:**
- `FOREIGN KEY (related_id) REFERENCES applications(id) ON DELETE CASCADE`
- `CHECK (due_at >= created_at)` — Due date cannot be before creation
- `CHECK (type IN ('call', 'email', 'review'))` — Valid task types

**Indexes:**
- `idx_tasks_due_at` — For date range queries
- `idx_tasks_related_id` — For fetching by application
- `idx_tasks_status_due` — For status + due date filters
- `idx_tasks_tenant` — For multi-tenant queries

---

## RLS Policies

### leads table

**SELECT Policy:**
- Admins (role = 'admin') can see all leads
- Counselors (role = 'counselor') can see:
  - Leads assigned to them (`owner_id = auth.uid()`)
  - Leads assigned to their team members (via `user_teams` junction table)

**INSERT Policy:**
- Admins can insert any lead
- Counselors can only insert leads assigned to themselves (`owner_id = auth.uid()`)

---

## Stripe Integration (Section 5)

See `docs/stripe-integration.md` for an 8–12 line explanation of:
- Creating a Checkout session
- Storing `payment_request` record
- Handling Stripe webhook (`checkout.session.completed`)
- Updating payment status
- Updating application stage or timeline

---

## Troubleshooting

### Frontend won't compile
- Ensure `.env.local` exists with valid Supabase credentials
- Check that `tsconfig.json` has `baseUrl` and `paths` configured
- Run `npm install` and `npm run dev` again

### Edge Function times out
- Verify `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set in function environment
- Check Supabase project is active and accessible
- Monitor function logs in Supabase dashboard

### Tasks don't appear on frontend
- Verify database schema and RLS policies are applied
- Check browser console for API errors
- Ensure `.env.local` has correct Supabase URL and anon key

### RLS policy denies access
- Verify user is authenticated and has correct role in JWT
- Check `user_teams` table has correct entries
- Ensure owner_id matches the requesting user's ID

---

## Next Steps

1. **Deploy frontend** to Vercel or your hosting provider
2. **Configure authentication** using Supabase Auth (email/password, OAuth, etc.)
3. **Add more features**:
   - Task scheduling and reminders
   - Real-time task updates via Supabase Realtime
   - Advanced filtering and search
   - Team management UI
4. **Implement Stripe payments** using the integration guide in `docs/stripe-integration.md`

---

## Contact & Support

For questions or issues, refer to:
- [Supabase Documentation](https://supabase.com/docs)
- [Next.js Documentation](https://nextjs.org/docs)
- [React Query Documentation](https://tanstack.com/query/latest)
- [Deno Documentation](https://docs.deno.com)

---

**Status**: ✅ All 5 sections complete and ready for testing
