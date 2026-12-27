// Fictional teams and players. `bowlers` lists indexes into `players`.
export const TEAMS = {
  KON: {
    code: 'KON', name: 'Konkan Tides', short: 'Tides',
    players: ['T. Barve', 'S. Kolhe', 'A. Munshi', 'R. Pinge', 'N. Dhumal', 'V. Lotlikar', 'K. Gawas', 'M. Chodankar', 'P. Rane', 'D. Sathe', 'J. Naroji'],
    bowlers: [6, 7, 8, 9, 10, 5],
  },
  DEC: {
    code: 'DEC', name: 'Deccan Falcons', short: 'Falcons',
    players: ['H. Vemula', 'Y. Bhaskara', 'I. Qadri', 'L. Nandyal', 'O. Sripada', 'B. Medak', 'C. Yellapu', 'G. Talwar', 'U. Rachakonda', 'W. Kondapi', 'F. Zameer'],
    bowlers: [6, 7, 8, 9, 10, 5],
  },
  ARA: {
    code: 'ARA', name: 'Aravalli Larks', short: 'Larks',
    players: ['D. Mewari', 'K. Shekhawat', 'R. Panwar', 'V. Sisodia', 'N. Bairwa', 'A. Gurjar', 'M. Rathi', 'H. Chundawat', 'S. Dadhich', 'J. Soni', 'P. Kumawat'],
    bowlers: [6, 7, 8, 9, 10, 5],
  },
  MAL: {
    code: 'MAL', name: 'Malabar Herons', short: 'Herons',
    players: ['A. Kurup', 'S. Nambiar', 'J. Thekkan', 'R. Marar', 'V. Poduval', 'B. Kaimal', 'E. Mathai', 'N. Panicker', 'T. Warrier', 'G. Moosad', 'C. Ittoop'],
    bowlers: [6, 7, 8, 9, 10, 5],
  },
};

/** "O. Sripada" -> "Sripada" */
export const surname = (player) => player.slice(player.indexOf(' ') + 1);
