import { useState, useEffect, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { UserAvatar } from './UserAvatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Send, MoreVertical, Phone, Video, MessageCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Message, Profile } from '@/types/chat';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';

interface ChatWindowProps {
  conversationId: string | null;
}

export const ChatWindow = ({ conversationId }: ChatWindowProps) => {
  const { user } = useAuth();
  const [messages, setMessages] = useState<(Message & { sender?: Profile })[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [otherUser, setOtherUser] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const fetchMessages = async () => {
    if (!conversationId || !user) return;
    setLoading(true);

    try {
      // Get messages
      const { data: messagesData, error } = await supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: true });

      if (error) throw error;

      // Get sender profiles
      const senderIds = [...new Set(messagesData?.map(m => m.sender_id) || [])];
      const { data: profiles } = await supabase
        .from('profiles')
        .select('*')
        .in('user_id', senderIds);

      const profileMap = new Map(profiles?.map(p => [p.user_id, p as Profile]));
      
      const messagesWithSenders = messagesData?.map(m => ({
        ...m,
        sender: profileMap.get(m.sender_id)
      })) || [];

      setMessages(messagesWithSenders);

      // Get other participant
      const { data: otherPart } = await supabase
        .from('conversation_participants')
        .select('user_id')
        .eq('conversation_id', conversationId)
        .neq('user_id', user.id)
        .single();

      if (otherPart) {
        const { data: otherProfile } = await supabase
          .from('profiles')
          .select('*')
          .eq('user_id', otherPart.user_id)
          .single();
        setOtherUser(otherProfile as Profile | null);
      }
    } catch (error) {
      console.error('Error fetching messages:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMessages();
  }, [conversationId, user]);

  // Subscribe to new messages
  useEffect(() => {
    if (!conversationId) return;

    const channel = supabase
      .channel(`messages-${conversationId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`
        },
        async (payload) => {
          const newMsg = payload.new as Message;
          
          // Get sender profile
          const { data: senderProfile } = await supabase
            .from('profiles')
            .select('*')
            .eq('user_id', newMsg.sender_id)
            .single();

          setMessages(prev => [...prev, { ...newMsg, sender: senderProfile as Profile }]);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversationId]);

  // Auto-scroll to bottom
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages]);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || !conversationId || !user || sending) return;

    setSending(true);
    try {
      const { error } = await supabase
        .from('messages')
        .insert({
          conversation_id: conversationId,
          sender_id: user.id,
          content: newMessage.trim()
        });

      if (error) throw error;
      setNewMessage('');
    } catch (error) {
      console.error('Error sending message:', error);
    } finally {
      setSending(false);
    }
  };

  if (!conversationId) {
    return (
      <div className="flex-1 flex items-center justify-center bg-background">
        <div className="text-center">
          <div className="w-20 h-20 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-primary/20 to-accent/20 flex items-center justify-center">
            <MessageCircle className="w-10 h-10 text-primary" />
          </div>
          <h3 className="text-xl font-semibold text-foreground mb-2">
            Bienvenue sur ChatApp
          </h3>
          <p className="text-muted-foreground">
            Sélectionnez une conversation ou créez-en une nouvelle
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col bg-background">
      {/* Header */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-border bg-card/50 backdrop-blur-sm">
        <div className="flex items-center gap-3">
          <UserAvatar
            src={otherUser?.avatar_url}
            name={otherUser?.display_name}
            status={otherUser?.status || 'offline'}
            size="md"
          />
          <div>
            <h3 className="font-semibold text-foreground">
              {otherUser?.display_name || 'Utilisateur'}
            </h3>
            <p className="text-xs text-muted-foreground capitalize">
              {otherUser?.status === 'online' ? 'En ligne' : 'Hors ligne'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-foreground">
            <Phone className="w-5 h-5" />
          </Button>
          <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-foreground">
            <Video className="w-5 h-5" />
          </Button>
          <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-foreground">
            <MoreVertical className="w-5 h-5" />
          </Button>
        </div>
      </div>

      {/* Messages */}
      <ScrollArea className="flex-1 p-4">
        <div className="space-y-4">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <div className="animate-spin rounded-full h-6 w-6 border-2 border-primary border-t-transparent" />
            </div>
          ) : messages.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <p>Aucun message</p>
              <p className="text-sm">Envoyez le premier message !</p>
            </div>
          ) : (
            messages.map((message, index) => {
              const isMe = message.sender_id === user?.id;
              const showAvatar = !isMe && (
                index === 0 || 
                messages[index - 1]?.sender_id !== message.sender_id
              );

              return (
                <div
                  key={message.id}
                  className={cn(
                    'flex items-end gap-2 animate-slide-in',
                    isMe ? 'flex-row-reverse' : 'flex-row'
                  )}
                >
                  {!isMe && (
                    <div className="w-8">
                      {showAvatar && (
                        <UserAvatar
                          src={message.sender?.avatar_url}
                          name={message.sender?.display_name}
                          size="sm"
                          showStatus={false}
                        />
                      )}
                    </div>
                  )}
                  <div
                    className={cn(
                      'max-w-[70%] px-4 py-2 rounded-2xl',
                      isMe 
                        ? 'bg-message-sent text-primary-foreground rounded-br-md' 
                        : 'bg-message-received text-foreground rounded-bl-md'
                    )}
                  >
                    <p className="text-sm break-words">{message.content}</p>
                    <p className={cn(
                      'text-[10px] mt-1',
                      isMe ? 'text-primary-foreground/70' : 'text-muted-foreground'
                    )}>
                      {format(new Date(message.created_at), 'HH:mm', { locale: fr })}
                    </p>
                  </div>
                </div>
              );
            })
          )}
          <div ref={scrollRef} />
        </div>
      </ScrollArea>

      {/* Input */}
      <form onSubmit={sendMessage} className="p-4 border-t border-border bg-card/50 backdrop-blur-sm">
        <div className="flex items-center gap-2">
          <Input
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            placeholder="Écrivez un message..."
            className="flex-1 bg-secondary border-border focus:border-primary"
            disabled={sending}
          />
          <Button 
            type="submit" 
            size="icon"
            disabled={!newMessage.trim() || sending}
            className="bg-primary hover:bg-primary/90 text-primary-foreground"
          >
            <Send className="w-4 h-4" />
          </Button>
        </div>
      </form>
    </div>
  );
};
