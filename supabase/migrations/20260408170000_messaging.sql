-- Messaging Module: conversations, participants, messages
-- Timestamp: 20260408170000

-- 1. Types
DROP TYPE IF EXISTS public.conversation_type CASCADE;
CREATE TYPE public.conversation_type AS ENUM ('direct', 'group', 'broadcast');

DROP TYPE IF EXISTS public.message_status CASCADE;
CREATE TYPE public.message_status AS ENUM ('sent', 'delivered', 'read');

-- 2. Tables
CREATE TABLE IF NOT EXISTS public.conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT,
    conversation_type public.conversation_type DEFAULT 'direct'::public.conversation_type,
    created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    last_message_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.conversation_participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
    joined_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    last_read_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(conversation_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    msg_status public.message_status DEFAULT 'sent'::public.message_status,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 3. Indexes
CREATE INDEX IF NOT EXISTS idx_conversations_created_by ON public.conversations(created_by);
CREATE INDEX IF NOT EXISTS idx_conversations_last_message_at ON public.conversations(last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversation_participants_conversation_id ON public.conversation_participants(conversation_id);
CREATE INDEX IF NOT EXISTS idx_conversation_participants_user_id ON public.conversation_participants(user_id);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON public.messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_messages_sender_id ON public.messages(sender_id);
CREATE INDEX IF NOT EXISTS idx_messages_created_at ON public.messages(created_at DESC);

-- 4. Helper function: check if user is participant
CREATE OR REPLACE FUNCTION public.is_conversation_participant(conv_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
SELECT EXISTS (
    SELECT 1 FROM public.conversation_participants cp
    WHERE cp.conversation_id = conv_id AND cp.user_id = auth.uid()
)
$$;

-- 5. Enable RLS
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

-- 6. RLS Policies: conversations
DROP POLICY IF EXISTS "participants_can_view_conversations" ON public.conversations;
CREATE POLICY "participants_can_view_conversations"
ON public.conversations
FOR SELECT
TO authenticated
USING (public.is_conversation_participant(id));

DROP POLICY IF EXISTS "authenticated_can_create_conversations" ON public.conversations;
CREATE POLICY "authenticated_can_create_conversations"
ON public.conversations
FOR INSERT
TO authenticated
WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "creator_can_update_conversations" ON public.conversations;
CREATE POLICY "creator_can_update_conversations"
ON public.conversations
FOR UPDATE
TO authenticated
USING (created_by = auth.uid())
WITH CHECK (created_by = auth.uid());

-- RLS Policies: conversation_participants
DROP POLICY IF EXISTS "participants_can_view_own_participation" ON public.conversation_participants;
CREATE POLICY "participants_can_view_own_participation"
ON public.conversation_participants
FOR SELECT
TO authenticated
USING (public.is_conversation_participant(conversation_id));

DROP POLICY IF EXISTS "authenticated_can_add_participants" ON public.conversation_participants;
CREATE POLICY "authenticated_can_add_participants"
ON public.conversation_participants
FOR INSERT
TO authenticated
WITH CHECK (true);

DROP POLICY IF EXISTS "users_can_update_own_participation" ON public.conversation_participants;
CREATE POLICY "users_can_update_own_participation"
ON public.conversation_participants
FOR UPDATE
TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

-- RLS Policies: messages
DROP POLICY IF EXISTS "participants_can_view_messages" ON public.messages;
CREATE POLICY "participants_can_view_messages"
ON public.messages
FOR SELECT
TO authenticated
USING (public.is_conversation_participant(conversation_id));

DROP POLICY IF EXISTS "participants_can_send_messages" ON public.messages;
CREATE POLICY "participants_can_send_messages"
ON public.messages
FOR INSERT
TO authenticated
WITH CHECK (
    sender_id = auth.uid()
    AND public.is_conversation_participant(conversation_id)
);

DROP POLICY IF EXISTS "sender_can_update_own_messages" ON public.messages;
CREATE POLICY "sender_can_update_own_messages"
ON public.messages
FOR UPDATE
TO authenticated
USING (sender_id = auth.uid())
WITH CHECK (sender_id = auth.uid());

-- 7. Trigger: update last_message_at on conversations
CREATE OR REPLACE FUNCTION public.update_conversation_last_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    UPDATE public.conversations
    SET last_message_at = NEW.created_at, updated_at = NOW()
    WHERE id = NEW.conversation_id;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_message_inserted ON public.messages;
CREATE TRIGGER on_message_inserted
    AFTER INSERT ON public.messages
    FOR EACH ROW
    EXECUTE FUNCTION public.update_conversation_last_message();

-- 8. Mock data removed
-- Conversations and messages are created through the application UI.
