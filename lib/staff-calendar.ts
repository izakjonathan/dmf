// Date-scoped response. Do not include an administrator booking or roster here.
export type StaffCalendarResponse = {
  day: string;
  employee: string;
  bookings: {
    id: string;
    act: string;
    musicianCount: number;
    lineupReady: boolean;
    genre: string;
    start: string;
    end: string;
    sets: number | null;
    minutesPerSet: number | null;
    getIn: string;
    soundcheck: "Yes" | "No" | null;
    soundcheckTime: string;
    requests: string;
    notes: string;
    attendance: "unavailable" | "pending" | "performed" | "deviation";
  }[];
};
