export type Transaction = {
  id: number;
  amount: number;
  currency: string;
  categoryUuid: string;
  accountUuid: string;
  booked: boolean;
  bookingDate: Date;
  categoryId?: number;
  category?: string;
  purpose?: string;
  name?: string;
  valueDate?: Date;
};

export type TransactionsByAccount = {
  transactions: Transaction[];
}[];

export type InteropAccount = {
  accountNumber: string;
  name: string;
  balance: [number, string][];
  currency: string;
  group: boolean;
  indentation: number;
  icon: string;
  portfolio: boolean;
  uuid: string;
};

export type Category = {
  budget:
    | Record<string, never>
    | {
        amount: number;
        available: number;
        period: 'monthly' | 'quarterly' | 'yearly' | 'total';
      };
  name: string;
  currency: string;
  default: boolean;
  group: boolean;
  icon: string;
  indentation: number;
  uuid: string;
};

export type Account = {
  name: string;
  balance: number;
  group: boolean;
  indentation: number;
  portfolio: boolean;
  icon: string;
  uuid: string;
  number: string;
};

export type AmountWithTransactions = {
  amount: number;
  transactions: Transaction[];
};

export type Balance = {
  total: number;
  categories: {
    [id: string]: AmountWithTransactions;
  };
  uncategorised: AmountWithTransactions;
};

export type Balances = {
  [month: string]: undefined | Balance;
};
