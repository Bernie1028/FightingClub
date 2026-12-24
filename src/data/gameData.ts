import rawMoves from '../../data/moves_data.json';
import rawStage from '../../data/stage_data.json';
import { loadGameData } from './loader';

/** The bundled design data, validated once at startup. */
export const GAME_DATA = loadGameData(rawMoves, rawStage);
