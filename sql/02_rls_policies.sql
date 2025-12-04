CREATE TABLE IF NOT EXISTS user_teams (
    user_id UUID NOT NULL,
    team_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, team_id)
);

CREATE INDEX IF NOT EXISTS idx_user_teams_user ON user_teams(user_id);
CREATE INDEX IF NOT EXISTS idx_user_teams_team ON user_teams(team_id);

CREATE TABLE IF NOT EXISTS teams (
    team_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE leads ENABLE ROW LEVEL SECURITY;

CREATE POLICY select_leads_policy ON leads
    FOR SELECT
    USING (
        (auth.jwt() ->> 'role' = 'admin')
        OR (
            auth.jwt() ->> 'role' = 'counselor'
            AND (
                owner_id = auth.uid()
                OR owner_id IN (
                    SELECT ut2.user_id
                    FROM user_teams ut1
                    JOIN user_teams ut2 ON ut1.team_id = ut2.team_id
                    WHERE ut1.user_id = auth.uid()
                )
            )
        )
    );

CREATE POLICY insert_leads_policy ON leads
    FOR INSERT
    WITH CHECK (
        (auth.jwt() ->> 'role' = 'admin')
        OR (
            auth.jwt() ->> 'role' = 'counselor'
            AND owner_id = auth.uid()
        )
    );

CREATE POLICY update_leads_policy ON leads
    FOR UPDATE
    USING (
        (auth.jwt() ->> 'role' = 'admin')
        OR (
            auth.jwt() ->> 'role' = 'counselor'
            AND owner_id = auth.uid()
        )
    );

CREATE POLICY delete_leads_policy ON leads
    FOR DELETE
    USING (auth.jwt() ->> 'role' = 'admin');