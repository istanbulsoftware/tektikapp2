export type SupportMode = 'courier' | 'taxi' | 'tow';
export type SupportCategory = 'general' | 'payment' | 'technical' | 'account' | 'operation';
export type SupportPriority = 'low' | 'normal' | 'high' | 'urgent';
export type SupportStatus = 'open' | 'in_progress' | 'waiting_user' | 'resolved' | 'closed';
export type SupportSenderType = 'user' | 'support';

export interface SupportAttachment {
  url: string;
  name?: string;
}

export interface SupportMessage {
  _id: string;
  senderType: SupportSenderType;
  senderId: string;
  message: string;
  attachments: SupportAttachment[];
  createdAt: string;
}

export interface SupportTicket {
  _id: string;
  ticketNo: string;
  createdBy: string;
  requesterRole: string;
  mode: SupportMode;
  subject: string;
  category: SupportCategory;
  priority: SupportPriority;
  status: SupportStatus;
  lastMessageAt: string;
  messages: SupportMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface SupportTicketListResponse {
  items: SupportTicket[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface CreateSupportTicketPayload {
  mode: SupportMode;
  subject: string;
  category: SupportCategory;
  priority: SupportPriority;
  message: string;
  attachments?: SupportAttachment[];
}

export interface AddSupportMessagePayload {
  message: string;
  attachments?: SupportAttachment[];
}
