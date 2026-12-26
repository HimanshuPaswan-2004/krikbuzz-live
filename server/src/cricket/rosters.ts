import type { TeamInfo } from '../../../shared/types.js';

export interface Squad {
  info: TeamInfo;
  batters: string[];
  bowlers: string[];
}

export const TEAM_IND: Squad = {
  info: {
    code: 'IND',
    name: 'India XI',
    color: '#0EA5E9',
    accent: '#38BDF8',
  },
  batters: [
    'Yashasvi Jaiswal',
    'Rohit Sharma',
    'Suryakumar Yadav',
    'Tilak Varma',
    'Hardik Pandya',
    'Rinku Singh',
    'Axar Patel',
    'Ravindra Jadeja',
    'Arshdeep Singh',
    'Jasprit Bumrah',
    'Kuldeep Yadav',
  ],
  bowlers: [
    'Jasprit Bumrah',
    'Arshdeep Singh',
    'Hardik Pandya',
    'Axar Patel',
    'Kuldeep Yadav',
  ],
};

export const TEAM_AUS: Squad = {
  info: {
    code: 'AUS',
    name: 'Australia XI',
    color: '#F59E0B',
    accent: '#FBBF24',
  },
  batters: [
    'Travis Head',
    'Mitchell Marsh',
    'Glenn Maxwell',
    'Josh Inglis',
    'Marcus Stoinis',
    'Tim David',
    'Matthew Short',
    'Pat Cummins',
    'Mitchell Starc',
    'Adam Zampa',
    'Josh Hazlewood',
  ],
  bowlers: [
    'Mitchell Starc',
    'Josh Hazlewood',
    'Pat Cummins',
    'Adam Zampa',
    'Glenn Maxwell',
  ],
};

export function getSquadByCode(code: string): Squad {
  return code === 'AUS' ? TEAM_AUS : TEAM_IND;
}
