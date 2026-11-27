// Registro dos adaptadores: cada tela devolve o mesmo formato do dados(estado) do mock.
import Main from './main.js';
import Teses from './teses.js';
import Ativos from './ativos.js';
import Explorador from './explorador.js';
import Mercados from './mercados.js';
import Pipeline from './pipeline.js';
import Fronteira from './fronteira.js';
import Alertas from './alertas-tela.js';
import Carteira from './carteira.js';
import Conexoes from './conexoes.js';

export const ADAPTADORES = { Main, Teses, Ativos, Explorador, Mercados, Pipeline, Fronteira, Alertas, Carteira, Conexoes };
