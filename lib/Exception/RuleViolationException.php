<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Exception;

/** Visitor input a rule does not accept; the code lets the page explain it in the visitor's language. */
final class RuleViolationException extends \InvalidArgumentException {
	public function __construct(public readonly string $ruleCode, string $message, public readonly ?int $limit = null) {
		parent::__construct($message);
	}

	/** @return array{code: string, message: string, limit?: int} */
	public function payload(): array {
		return ['code' => $this->ruleCode, 'message' => $this->getMessage()] + ($this->limit === null ? [] : ['limit' => $this->limit]);
	}
}
