package api

import "net/http"

// handleWordbankSummary says how many words the standard word bank has at
// each level and in each topic.
func (s *Server) handleWordbankSummary(w http.ResponseWriter, r *http.Request) {
	sum, err := s.Store.WordbankCount(r.Context())
	if err != nil {
		s.failErr(w, err, "word bank summary")
		return
	}
	writeJSON(w, http.StatusOK, sum)
}
